const conversionGate = new RequestGate();
const sidebarGate = new RequestGate();
const selectionGate = new RequestGate();
const rawGate = new RequestGate();

const state = {
    inputText: '',
    segments: [],
    requestId: 0,
    inputRevision: 0,
    latestRequestId: 0,
    showEtymology: false,
    showSpaces: localStorage.getItem('ui-spaces') !== 'false',
    showHighlight: localStorage.getItem('ui-highlight') !== 'false',
    layoutMode: ['aligned', 'mixed', 'original'].includes(localStorage.getItem('ui-layout')) ? localStorage.getItem('ui-layout') : 'aligned',
    selectedSegmentId: null,
    sidebarEntry: null,
    sidebarSegment: null,
    lastSearchResults: null,
    lastSearchQuery: '',
    lastSearchType: 'written_form',
    lastProcessingMs: null,
    conversionError: null,
    isConverting: false,
    debounceTimer: null,
    isComposing: false,
    sidebarOpen: false,
    sidebarClosed: false,
    currentRequestedEntryId: null,
    entryRequestCounter: 0,
    dictDataDate: null,
    userChoices: new Map(),
    language: LanguageRoutes.initialLanguage()
};

const UI = {
    zh: {
        etym: '词源', split: '注音', aligned: '对照', copy: '复制', clear: '清空',
        showSpaces: '显示空格', hideSpaces: '隐藏空格', highlight: '突出显示',
        ready: '就绪', converting: '转换中…', done: '转换完成', error: '转换失败',
        chars: '个字符', placeholder: '输入或粘贴韩语文本……',
        empty: '输入韩语文本后，汉谚混写结果会显示在这里。',
        dictionary: '词典搜索与详情', search: '搜索', searchPlaceholder: '搜索词典……',
        searchWord: '词条', searchOrigin: '原语', searchId: 'ID',
        word: '词条', origin: '原语', processing: '处理时间',
        definitions: '释义', examples: '例句', candidates: '候选选择',
        details: '查看完整原始数据', copied: '已复制', selected: '已选择',
        originalText: '原文', mixedText: '汉谚混写',
        legendConverted: '橙色：已可靠转换', legendAmbiguous: '蓝色：存在歧义，需选择候选',
        jsonData: 'JSON 词典数据',
        noTranslationNotice: '（暂无中文释义，显示韩语原文）',
        dateUpdated: d => `JSON 词典数据 更新于${d}`,
        dateUnknown: 'JSON 词典数据（日期未知）',
        dataShort: '数据', charsShort: n => `${n}字`,
        statusShort: { ready: '就绪', done: '完成', converting: '转换中…', error: '失败' },
        modalTitle: '信息与说明', modalLegend: '图例说明', modalDict: '词典数据', modalTime: '处理耗时', modalAbout: '关于项目', modalDownload: '前往国立国语院下载页面 ↗',
        audioError: '无法播放音频', copyEmpty: '没有可复制的文本', copyFailed: '复制失败',
        prevPage: '上一页', nextPage: '下一页',
        relationsTitle: '相关词'
    },
    ko: {
        etym: '어원', split: '주음', aligned: '대조', copy: '복사', clear: '지우기',
        showSpaces: '공백 표시', hideSpaces: '공백 숨기기', highlight: '강조 표시',
        ready: '준비', converting: '변환 중…', done: '변환 완료', error: '변환 오류',
        chars: '자', placeholder: '한국어 텍스트를 입력하거나 붙여넣으세요……',
        empty: '한국어를 입력하면 한자·한글 혼용 결과가 표시됩니다.',
        dictionary: '사전 검색 및 상세', search: '검색', searchPlaceholder: '사전 검색……',
        searchWord: '표제어', searchOrigin: '원어', searchId: 'ID',
        word: '표제어', origin: '원어', processing: '처리 시간',
        definitions: '뜻풀이', examples: '용례', candidates: '후보 선택',
        details: '전체 원본 데이터 보기', copied: '복사되었습니다', selected: '선택됨',
        originalText: '원문', mixedText: '한자·한글 혼용',
        legendConverted: '주황색: 신뢰할 수 있는 변환', legendAmbiguous: '파란색: 중의적이며 후보 선택 필요',
        jsonData: 'JSON 사전 데이터',
        noTranslationNotice: '',
        dateUpdated: d => `JSON 사전 데이터 업데이트: ${d}`,
        dateUnknown: 'JSON 사전 데이터 (날짜 미상)',
        dataShort: '데이터', charsShort: n => `${n}자`,
        statusShort: { ready: '준비', done: '완료', converting: '변환 중…', error: '오류' },
        modalTitle: '정보 및 안내', modalLegend: '범례 안내', modalDict: '사전 데이터', modalTime: '처리 시간', modalAbout: '프로젝트 정보', modalDownload: '국립국어원 다운로드 페이지로 이동 ↗',
        audioError: '음원 링크를 재생할 수 없습니다', copyEmpty: '복사할 텍스트가 없습니다', copyFailed: '복사 실패',
        prevPage: '이전', nextPage: '다음',
        relationsTitle: '관련어'
    },
    en: {
        etym: 'Etymology', split: 'Reading', aligned: 'Aligned', copy: 'Copy', clear: 'Clear',
        showSpaces: 'Show spaces', hideSpaces: 'Hide spaces', highlight: 'Highlight',
        ready: 'Ready', converting: 'Converting…', done: 'Done', error: 'Error',
        chars: 'characters', placeholder: 'Enter or paste Korean text…',
        empty: 'Your Korean–Hanja mixed-script result will appear here.',
        dictionary: 'Dictionary', search: 'Search', searchPlaceholder: 'Search the dictionary…',
        searchWord: 'Word', searchOrigin: 'Origin', searchId: 'ID',
        word: 'Word', origin: 'Origin', processing: 'Processing time',
        definitions: 'Definitions', examples: 'Examples', candidates: 'Candidates',
        details: 'View full source data', copied: 'Copied', selected: 'Selected',
        originalText: 'Original', mixedText: 'Mixed script',
        legendConverted: 'Orange: reliable conversion', legendAmbiguous: 'Blue: ambiguous; choose a candidate',
        jsonData: 'JSON dictionary data',
        noTranslationNotice: '(No English translation available, showing Korean original)',
        dateUpdated: d => `JSON dictionary data updated ${d}`,
        dateUnknown: 'JSON dictionary data (date unknown)',
        dataShort: 'Data', charsShort: n => `${n} chars`,
        statusShort: { ready: 'Ready', done: 'Done', converting: 'Converting…', error: 'Error' },
        modalTitle: 'Information & Legend', modalLegend: 'Legend', modalDict: 'Dictionary Data', modalTime: 'Processing Time', modalAbout: 'About Project', modalDownload: 'Go to National Institute of Korean Language download ↗',
        audioError: 'Could not play audio', copyEmpty: 'No text to copy', copyFailed: 'Copy failed',
        prevPage: 'Prev', nextPage: 'Next',
        relationsTitle: 'Related'
    }
};

const DICTIONARY_LANGUAGE = {
    zh: '중국어', ko: null, en: '영어', ja: '일본어',
    fr: '프랑스어', es: '스페인어', ru: '러시아어', vi: '베트남어',
    mn: '몽골어', ar: '아랍어', th: '타이어', id: '인도네시아어'
};

const MESSAGES = {
    zh: { loading: '加载中…', searching: '搜索中…', searchFailed: '搜索失败', noResults: '没有搜索结果', results: '搜索结果', reference: '参考', guide: '点击正文中的词语，或使用上方搜索框查询词典。', koreanDefinition: '韩语释义', koreanExamples: '韩语例句' },
    ko: { loading: '불러오는 중…', searching: '검색 중…', searchFailed: '검색 실패', noResults: '검색 결과가 없습니다', results: '검색 결과', reference: '참고', guide: '본문의 단어를 클릭하거나 위 검색창에서 사전을 검색하세요.', koreanDefinition: '한국어 뜻풀이', koreanExamples: '한국어 용례' },
    en: { loading: 'Loading…', searching: 'Searching…', searchFailed: 'Search failed', noResults: 'No results', results: 'Search results', reference: 'Note', guide: 'Click a word in the text or search the dictionary above.', koreanDefinition: 'Korean definition', koreanExamples: 'Korean examples' }
};

const EXAMPLE_LABELS = {
    zh: { phrase: '短语', sentence: '例句', dialogue: '对话' },
    ko: { phrase: '구', sentence: '문장', dialogue: '대화' },
    en: { phrase: 'Phrases', sentence: 'Sentences', dialogue: 'Dialogue' }
};

const META_LABELS = {
    zh: { id: '词条 ID', unit: '词汇类型', semantic: '语义分类', subject: '主题分类', word: '单词' },
    ko: { id: '표제어 ID', unit: '어휘 유형', semantic: '의미 범주', subject: '주제 분류', word: '단어' },
    en: { id: 'Entry ID', unit: 'Lexical type', semantic: 'Semantic category', subject: 'Subject category', word: 'Word' }
};

const uiLocaleInflight = new Map();
function ensureUiLocale(lang) {
    if (!lang || UI[lang]) return Promise.resolve();
    if (uiLocaleInflight.has(lang)) return uiLocaleInflight.get(lang);
    const p = fetch(`/static/i18n/ui-${encodeURIComponent(lang)}.json`)
        .then(r => (r.ok ? r.json() : null))
        .then(bundle => {
            if (!bundle || typeof bundle !== 'object') return;
            if (bundle.UI) UI[lang] = bundle.UI;
            if (bundle.MESSAGES) MESSAGES[lang] = bundle.MESSAGES;
            if (bundle.EXAMPLE_LABELS) EXAMPLE_LABELS[lang] = bundle.EXAMPLE_LABELS;
            if (bundle.META_LABELS) META_LABELS[lang] = bundle.META_LABELS;
        })
        .catch(() => undefined)
        .finally(() => { uiLocaleInflight.delete(lang); });
    uiLocaleInflight.set(lang, p);
    return p;
}

const t = key => (UI[state.language] || UI.zh)[key] ?? UI.zh[key] ?? '';
const m = key => (MESSAGES[state.language] || MESSAGES.zh)[key] ?? MESSAGES.zh[key] ?? '';

const localizePOS = value => {
    if (window.categoryI18n) return window.categoryI18n.localizePOS(value, state.language);
    return value;
};

const localizeLevel = value => {
    if (window.categoryI18n) return window.categoryI18n.localizeLevel(value, state.language);
    return value;
};

const preferredEquivalent = sense => {
    const language = DICTIONARY_LANGUAGE[state.language];
    return language ? (sense.equivalents || []).find(eq => eq.language === language) : null;
};

// DOM Elements
const elInput = document.getElementById('text-input');
const elResult = document.getElementById('result-area');
const elCharCount = document.getElementById('char-count');
const elStatus = document.getElementById('convert-status');
const elSidebar = document.getElementById('sidebar');
const elSidebarContent = document.getElementById('sidebar-content');
const elProcTime = document.getElementById('proc-time');

// Buttons & Inputs
const btnEtym = document.getElementById('btn-etym');
const btnLayout = document.getElementById('btn-layout');
const btnCopy = document.getElementById('btn-copy');
const btnClear = document.getElementById('btn-clear');
const btnShowSpaces = document.getElementById('btn-show-spaces');
const btnHighlight = document.getElementById('btn-highlight');
const btnCloseSidebar = document.getElementById('btn-close-sidebar');
const btnSearch = document.getElementById('btn-search');
const inputSearch = document.getElementById('search-input');
const selectSearch = document.getElementById('search-type');
const selectLanguage = document.getElementById('language-select');

function updateLayoutButton() {
    btnLayout.querySelectorAll('.mode-option').forEach(el => {
        el.textContent = el.dataset.mode === 'aligned' ? t('split') : (el.dataset.mode === 'mixed' ? t('mixedText') : t('originalText'));
        el.classList.toggle('active', el.dataset.mode === state.layoutMode);
    });
}

function updateHighlightState() {
    btnHighlight.textContent = t('highlight');
    btnHighlight.setAttribute('aria-pressed', String(state.showHighlight));
    btnHighlight.classList.toggle('active-on', state.showHighlight);
    btnHighlight.classList.toggle('highlight-off', !state.showHighlight);
    elResult.classList.toggle('highlight-off', !state.showHighlight);
}

function updateFooterDictDate() {
    const link = document.getElementById('dictionary-json-link');
    if (!link) return;
    if (window.innerWidth <= 768) {
        link.textContent = (UI[state.language] || UI.zh).dataShort || UI.zh.dataShort || '数据';
        return;
    }
    if (state.dictDataDate) {
        const tmpl = (UI[state.language] || UI.zh).dateUpdated || UI.zh.dateUpdated;
        link.textContent = typeof tmpl === 'function' ? tmpl(state.dictDataDate) : String(tmpl).replace('{date}', state.dictDataDate);
    } else {
        link.textContent = (UI[state.language] || UI.zh).dateUnknown || UI.zh.dateUnknown;
    }
}

function updateModalTexts() {
    const lang = state.language;
    const ui = UI[lang] || UI.zh;
    const setTxt = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };
    setTxt('modal-title', ui.modalTitle || '信息与说明');
    setTxt('modal-legend-title', ui.modalLegend || '图例说明');
    setTxt('modal-dict-title', ui.modalDict || '词典数据');
    setTxt('modal-time-title', ui.modalTime || '处理耗时');
    setTxt('modal-author-title', ui.modalAbout || '关于项目');
    setTxt('modal-dict-link', ui.modalDownload || '前往国立国语院下载页面 ↗');
    setTxt('modal-legend-converted', ui.legendConverted || '橙色：已可靠转换');
    setTxt('modal-legend-ambiguous', ui.legendAmbiguous || '蓝色：存在歧义，需选择候选');

    const modalDictDate = document.getElementById('modal-dict-date');
    if (modalDictDate) {
        if (state.dictDataDate) {
            const tmpl = ui.dateUpdated || UI.zh.dateUpdated;
            modalDictDate.textContent = typeof tmpl === 'function' ? tmpl(state.dictDataDate) : String(tmpl).replace('{date}', state.dictDataDate);
        } else {
            modalDictDate.textContent = ui.dateUnknown || UI.zh.dateUnknown;
        }
    }
}

function updateFooterStats() {
    const isMobile = window.innerWidth <= 768;
    const lang = state.language;
    const len = state.inputText.length;
    const hasResult = state.segments && state.segments.length > 0;
    const statusKey = state.isConverting ? 'converting' : hasResult ? 'done' : 'ready';
    const statusText = state.conversionError;

    if (isMobile) {
        const compactChars = (UI[lang] || UI.zh).charsShort || UI.zh.charsShort || '{n}字';
        elCharCount.textContent = typeof compactChars === 'function' ? compactChars(len) : String(compactChars).replace('{n}', len);

        const compactStatus = (UI[lang] || UI.zh).statusShort || UI.zh.statusShort || {};
        elStatus.textContent = statusText || compactStatus[statusKey] || t(statusKey);

        elProcTime.textContent = state.lastProcessingMs != null ? `${state.lastProcessingMs}ms` : '—';

        const dictLink = document.getElementById('dictionary-json-link');
        if (dictLink) {
            dictLink.textContent = (UI[lang] || UI.zh).dataShort || UI.zh.dataShort || '数据';
        }
    } else {
        elCharCount.textContent = `${len} ${t('chars')}`;
        elStatus.textContent = statusText || t(statusKey);
        elProcTime.textContent = state.lastProcessingMs != null
            ? `${t('processing')}: ${state.lastProcessingMs} ms`
            : '—';
        updateFooterDictDate();
    }

    const modalTime = document.getElementById('modal-time-val');
    if (modalTime) {
        modalTime.textContent = state.lastProcessingMs != null ? `${state.lastProcessingMs} ms` : '—';
    }

    adjustFooterAndToolbarForSpace();
}

function adjustFooterAndToolbarForSpace() {
    const timeSep = document.querySelector('.footer-time-sep');
    const timeItem = document.querySelector('.footer-time-item');
    const footer = document.getElementById('main-footer');
    const toolbar = document.getElementById('result-toolbar');

    if (window.innerWidth > 768) {
        if (timeSep) timeSep.style.display = 'none';
        if (timeItem) timeItem.style.display = 'inline';
        if (toolbar) toolbar.classList.remove('toolbar-2x2');
        return;
    }

    const longLangs = ['ru', 'fr', 'es', 'vi', 'id', 'th', 'ar', 'mn'];
    if (toolbar) {
        if (window.innerWidth <= 360 || (longLangs.includes(state.language) && window.innerWidth <= 420)) {
            toolbar.classList.add('toolbar-2x2');
        } else {
            toolbar.classList.remove('toolbar-2x2');
        }
    }

    if (timeSep) timeSep.style.display = 'inline';
    if (timeItem) timeItem.style.display = 'inline';

    if (footer && footer.scrollWidth > footer.clientWidth) {
        if (timeSep) timeSep.style.display = 'none';
        if (timeItem) timeItem.style.display = 'none';
    }
}

async function fetchDictVersion() {
    try {
        const resp = await fetch('/api/version');
        if (resp.ok) {
            const data = await resp.json();
            if (typeof window !== 'undefined' && window.cfSetDictVersion) {
                window.cfSetDictVersion(data.data_version ?? null);
            }
            if (data.data_version) {
                const matched = String(data.data_version).match(/(\d{4})[-_]?(\d{2})[-_]?(\d{2})/);
                if (matched) {
                    state.dictDataDate = `${matched[1]}_${matched[2]}_${matched[3]}`;
                }
            }
        }
    } catch (e) {
        console.warn('Failed to fetch dictionary version:', e);
    }
    updateFooterDictDate();
    updateModalTexts();
}

let lastFocusedElementBeforeModal = null;
function openInfoModal() {
    lastFocusedElementBeforeModal = document.activeElement;
    const modal = document.getElementById('info-modal');
    if (!modal) return;
    modal.style.display = 'flex';
    modal.setAttribute('aria-hidden', 'false');
    const closeBtn = document.getElementById('btn-close-modal');
    if (closeBtn) closeBtn.focus();
}

function closeInfoModal() {
    const modal = document.getElementById('info-modal');
    if (!modal) return;
    modal.style.display = 'none';
    modal.setAttribute('aria-hidden', 'true');
    if (lastFocusedElementBeforeModal && typeof lastFocusedElementBeforeModal.focus === 'function') {
        lastFocusedElementBeforeModal.focus();
    }
}

function applyLanguage() {
    if (!UI[state.language]) {
        const targetLang = state.language;
        ensureUiLocale(targetLang).then(() => {
            if (state.language === targetLang && UI[targetLang]) applyLanguage();
        });
    }
    document.documentElement.lang = state.language;
    document.title = '汉谚混写·국한문혼용체';
    selectLanguage.value = state.language;

    btnEtym.textContent = t('etym');
    updateLayoutButton();
    btnCopy.textContent = t('copy');
    btnClear.textContent = t('clear');
    btnShowSpaces.textContent = state.showSpaces ? t('hideSpaces') : t('showSpaces');
    updateHighlightState();

    // Example text is inserted as editable content during initialization
    elInput.placeholder = '';
    
    document.getElementById('sidebar-title').textContent = t('dictionary');
    inputSearch.placeholder = t('searchPlaceholder');
    btnSearch.textContent = t('search');

    if (selectSearch.options.length >= 3) {
        selectSearch.options[0].textContent = t('searchWord');
        selectSearch.options[1].textContent = t('searchOrigin');
        selectSearch.options[2].textContent = t('searchId');
    }

    document.getElementById('legend-converted').textContent = t('legendConverted');
    document.getElementById('legend-ambiguous').textContent = t('legendAmbiguous');
    updateFooterDictDate();
    updateModalTexts();
    updateFooterStats();

    const sidebarEmpty = document.getElementById('sidebar-empty');
    if (sidebarEmpty) sidebarEmpty.textContent = m('guide');

    renderResult();
    if (state.sidebarEntry && !state.sidebarClosed) {
        renderSidebar(state.sidebarSegment);
        if (typeof window !== 'undefined' && window.categoryI18n && window.categoryI18n.ensure) {
            const targetLang = state.language;
            window.categoryI18n.ensure(targetLang).then(() => {
                if (state.language === targetLang && state.sidebarEntry && !state.sidebarClosed) {
                    renderSidebar(state.sidebarSegment);
                }
            });
        }
    } else if (state.lastSearchResults && !state.sidebarClosed) {
        renderSearchResults(state.lastSearchResults);
    }
}

selectLanguage.addEventListener('change', () => {
    state.language = selectLanguage.value;
    LanguageRoutes.navigate(state.language);
    applyLanguage();
});

window.addEventListener('popstate', () => {
    state.language = LanguageRoutes.fromPath() || LanguageRoutes.initialLanguage();
    LanguageRoutes.remember(state.language);
    applyLanguage();
});

const escapeHTML = str => String(str ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch]);

// Event Listeners
elInput.addEventListener('input', handleInput);
elInput.addEventListener('compositionstart', () => { state.isComposing = true; });
elInput.addEventListener('compositionend', (e) => {
    state.isComposing = false;
    handleInput(e);
});

btnEtym.addEventListener('click', () => {
    state.showEtymology = !state.showEtymology;
    btnEtym.classList.toggle('active', state.showEtymology);
    renderResult();
    if (state.showEtymology && state.segments.length && typeof window !== 'undefined' && window.cfPopulateOrigins) {
        const revision = state.inputRevision;
        const segmentsSnapshot = state.segments;
        window.cfPopulateOrigins(segmentsSnapshot).then(updated => {
            if (updated && state.showEtymology && revision === state.inputRevision && state.segments === segmentsSnapshot) {
                renderResult();
            }
        }).catch(() => undefined);
    }
});

btnLayout.addEventListener('click', () => {
    const modes = ['aligned', 'mixed', 'original'];
    state.layoutMode = modes[(modes.indexOf(state.layoutMode) + 1) % modes.length];
    try { localStorage.setItem('ui-layout', state.layoutMode); } catch (_) {}
    updateLayoutButton();
    renderResult();
});

// Space button: ONLY toggles text, NO class active, NO color change
btnShowSpaces.addEventListener('click', () => {
    state.showSpaces = !state.showSpaces;
    try { localStorage.setItem('ui-spaces', String(state.showSpaces)); } catch (_) {}
    btnShowSpaces.textContent = state.showSpaces ? t('hideSpaces') : t('showSpaces');
    renderResult();
});

btnHighlight.addEventListener('click', () => {
    state.showHighlight = !state.showHighlight;
    localStorage.setItem('ui-highlight', state.showHighlight);
    updateHighlightState();
});

btnCopy.addEventListener('click', copyResult);

btnClear.addEventListener('click', () => {
    clearTimeout(state.debounceTimer);
    state.latestRequestId = `invalid-${++state.requestId}`;
    state.inputRevision++;
    conversionGate.cancel();
    selectionGate.cancel();
    sidebarGate.cancel();
    rawGate.cancel();
    state.sidebarSegment = null;
    selectSegment(null);
    if (state.sidebarEntry && !state.sidebarClosed) renderSidebar();
    elInput.value = '';
    state.inputText = '';
    state.segments = [];
    state.selectedSegmentId = null;
    state.lastProcessingMs = null;
    state.conversionError = null;
    state.isConverting = false;
    renderResult();
    updateFooterStats();
});

btnCloseSidebar.addEventListener('click', closeSidebar);

const btnInfoModal = document.getElementById('btn-info-modal');
if (btnInfoModal) btnInfoModal.addEventListener('click', openInfoModal);
const btnCloseModal = document.getElementById('btn-close-modal');
if (btnCloseModal) btnCloseModal.addEventListener('click', closeInfoModal);
const infoModal = document.getElementById('info-modal');
if (infoModal) {
    infoModal.addEventListener('click', (e) => {
        if (e.target.id === 'info-modal') closeInfoModal();
    });
}
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        const modal = document.getElementById('info-modal');
        if (modal && modal.style.display !== 'none') {
            closeInfoModal();
        } else if (state.selectedSegmentId !== null) {
            clearSelection();
        }
    }
});

document.addEventListener('click', (e) => {
    if (state.selectedSegmentId === null) return;
    const sel = window.getSelection && window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().length > 0) return;
    const target = e.target;
    if (!(target instanceof Element)) return;
    if (!target.isConnected) return;
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    if (path.some(node => node instanceof Element && node.matches('#sidebar, #result-toolbar, header .controls, #info-modal, #btn-info-modal'))) return;
    const segEl = target.closest('[data-segment-id]');
    if (segEl && elResult.contains(segEl)) {
        const segId = parseInt(segEl.dataset.segmentId, 10);
        const seg = state.segments[segId] || state.segments.find(s => s.segment_id === segId);
        if (seg && !isPunctuationSegment(seg)) return;
    }
    if (target.closest('#sidebar, #result-toolbar, header .controls, #info-modal, #btn-info-modal')) return;
    clearSelection();
});

btnSearch.addEventListener('click', () => {
    const query = inputSearch.value.trim();
    if (query) searchDictionary(query, selectSearch.value);
});

inputSearch.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        const query = inputSearch.value.trim();
        if (query) searchDictionary(query, selectSearch.value);
    }
});

// Punctuation Detection: Strictly Unicode punctuation (\p{P}), excluding \p{S}
function isPunctuationSegment(seg) {
    if (!seg) return false;
    if (seg.is_punctuation) return true;
    const orig = (seg.original || '').trim();
    if (!orig) return false;
    return /^\p{P}+$/u.test(orig);
}

// Event Delegation for hover, click, and keyboard activation on segments
let hoveredSegmentEl = null;
elResult.addEventListener('mouseover', (e) => {
    const segEl = e.target.closest('[data-segment-id]');
    if (!segEl || segEl === hoveredSegmentEl) return;
    const segId = parseInt(segEl.dataset.segmentId, 10);
    const seg = state.segments[segId];
    if (!seg || isPunctuationSegment(seg)) return;
    if (hoveredSegmentEl) hoveredSegmentEl.classList.remove('seg-hover');
    hoveredSegmentEl = segEl;
    segEl.classList.add('seg-hover');
});

elResult.addEventListener('mouseout', (e) => {
    const segEl = e.target.closest('[data-segment-id]');
    if (!segEl || segEl.contains(e.relatedTarget)) return;
    segEl.classList.remove('seg-hover');
    if (hoveredSegmentEl === segEl) hoveredSegmentEl = null;
});

elResult.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const segEl = e.target.closest('[data-segment-id]');
    if (!segEl) return;
    e.preventDefault();
    segEl.click();
});

elResult.addEventListener('click', (e) => {
    const segEl = e.target.closest('[data-segment-id]');
    if (!segEl) return;
    const segId = parseInt(segEl.dataset.segmentId, 10);
    const seg = state.segments[segId] || state.segments.find(s => s.segment_id === segId);
    if (!seg || isPunctuationSegment(seg)) return;

    const sidebarVisible = !state.sidebarClosed && (window.innerWidth > 768 || elSidebar.classList.contains('open'));
    if (state.selectedSegmentId === segId && sidebarVisible) {
        clearSelection();
        return;
    }

    selectSegment(segId);
    openSidebar();

    if (seg.matched_entry_id) {
        lookupEntry(seg.matched_entry_id, seg);
    } else if (seg.candidates && seg.candidates.length > 0) {
        lookupEntry(seg.candidates[0].entry_id, seg);
    } else {
        inputSearch.value = seg.original.trim();
        searchDictionary(seg.original.trim(), 'written_form');
    }
});

// Input & Conversion
function handleInput(e) {
    state.inputText = elInput.value;
    try {
        if (state.inputText) localStorage.setItem('ui-draft-text', state.inputText);
        else localStorage.removeItem('ui-draft-text');
    } catch (_) {}
    state.conversionError = null;
    state.isConverting = !state.isComposing && state.inputText.trim().length > 0;
    state.latestRequestId = `invalid-${++state.requestId}`;
    state.inputRevision++;
    conversionGate.cancel();
    selectionGate.cancel();
    sidebarGate.cancel();
    rawGate.cancel();
    state.sidebarSegment = null;
    selectSegment(null);
    if (state.sidebarEntry && !state.sidebarClosed) renderSidebar();
    clearTimeout(state.debounceTimer);

    if (!state.isComposing && state.inputText.trim().length > 0) {
        updateFooterStats();
        state.debounceTimer = setTimeout(() => {
            convertText(state.inputText);
        }, 350);
    } else if (state.inputText.trim().length === 0) {
        state.segments = [];
        state.lastProcessingMs = null;
        renderResult();
        updateFooterStats();
    }
}

async function convertText(text) {
    const request = conversionGate.begin();
    state.conversionError = null;
    state.isConverting = true;
    updateFooterStats();
    const reqId = `req-${++state.requestId}`;
    state.latestRequestId = reqId;
    const startTime = performance.now();

    try {
        const data = await window.cfConvert(text, reqId);

        if (!request.isCurrent() || data.request_id !== state.latestRequestId) return;

        state.segments = data.segments || [];
        if (state.userChoices && state.userChoices.size > 0) {
            for (const seg of state.segments) {
                const chosenId = state.userChoices.get(seg.original);
                if (!chosenId || !seg.candidates) continue;
                const cand = seg.candidates.find(c => c.entry_id === chosenId);
                if (cand && 'replacement' in cand && 'is_reliable' in cand) {
                    applyLocalCandidateToSegment(seg, cand);
                }
            }
        }
        state.isConverting = false;
        const endTime = performance.now();
        state.lastProcessingMs = (endTime - startTime).toFixed(1);
        updateFooterStats();
        renderResult();
        if (state.showEtymology && typeof window !== 'undefined' && window.cfPopulateOrigins) {
            const segmentsSnapshot = state.segments;
            window.cfPopulateOrigins(segmentsSnapshot).then(updated => {
                if (updated && request.isCurrent() && state.showEtymology && state.segments === segmentsSnapshot) {
                    renderResult();
                }
            }).catch(() => undefined);
        }
    } catch (error) {
        if (error.name === 'AbortError' || !request.isCurrent()) return;
        console.error('Conversion error:', error);
        if (reqId === state.latestRequestId) {
            state.isConverting = false;
            state.conversionError = error.message && error.message.includes('词典服务') ? error.message : t('error');
            updateFooterStats();
        }
    }
}

async function lookupEntry(entryId, segmentData = null) {
    const request = sidebarGate.begin();
    rawGate.cancel();
    state.currentRequestedEntryId = entryId;
    if (!segmentData && typeof selectSegment === 'function') selectSegment(null);
    openSidebar();
    try {
        elSidebarContent.textContent = m('loading');
        const i18nReady = (typeof window !== 'undefined' && window.categoryI18n && window.categoryI18n.ensure)
            ? window.categoryI18n.ensure(state.language)
            : Promise.resolve();
        const [resp] = await Promise.all([
            fetch(`/api/entries/${entryId}`, { signal: request.signal }),
            i18nReady,
        ]);
        if (!resp.ok) throw new Error('Entry lookup failed');
        const data = await resp.json();
        if (!request.isCurrent() || state.sidebarClosed) return;
        state.sidebarEntry = data;
        state.sidebarSegment = segmentData;
        state.lastSearchResults = null;
        renderSidebar(segmentData);
    } catch (error) {
        if (!request.isCurrent() || state.sidebarClosed || error.name === 'AbortError') return;
        elSidebarContent.textContent = t('error');
    }
}

async function searchDictionary(query, searchType = 'written_form', page = 1) {
    const request = sidebarGate.begin();
    rawGate.cancel();
    state.currentRequestedEntryId = null;
    state.lastSearchQuery = query;
    state.lastSearchType = searchType;
    if (typeof selectSegment === 'function') selectSegment(null);
    openSidebar();
    try {
        elSidebarContent.textContent = m('searching');
        const i18nReady = (typeof window !== 'undefined' && window.categoryI18n && window.categoryI18n.ensure)
            ? window.categoryI18n.ensure(state.language)
            : Promise.resolve();
        const langParam = state.language ? `&lang=${encodeURIComponent(state.language)}` : '';
        const [resp] = await Promise.all([
            fetch(`/api/lookup?query=${encodeURIComponent(query)}&search_type=${encodeURIComponent(searchType)}&page=${page}&page_size=20${langParam}`, { signal: request.signal }),
            i18nReady,
        ]);
        if (!resp.ok) throw new Error('Search failed');
        const data = await resp.json();
        if (!request.isCurrent() || state.sidebarClosed) return;
        state.lastSearchResults = data;
        state.sidebarEntry = null;
        state.sidebarSegment = null;
        renderSearchResults(data);
        if (elSidebarContent) elSidebarContent.scrollTop = 0;
    } catch (error) {
        if (!request.isCurrent() || state.sidebarClosed || error.name === 'AbortError') return;
        state.lastSearchResults = null;
        elSidebarContent.textContent = m('searchFailed');
    }
}

function applyLocalCandidateToSegment(seg, candidate) {
    const reliable = !!(candidate.is_reliable && candidate.replacement);
    let display = seg.original;
    if (reliable && candidate.replacement) {
        const wf = candidate.written_form || '';
        display = wf.endsWith('하다') && seg.original !== wf && seg.original.startsWith(wf.slice(0, -2))
            ? candidate.replacement + seg.original.slice(candidate.replacement.length)
            : candidate.replacement;
    }
    const raw = candidate.origin_raw || null;
    const isHanja = raw ? /[\u3400-\u9fff]/u.test(raw) : false;
    Object.assign(seg, {
        display_text: display,
        matched_entry_id: candidate.entry_id,
        origin_raw: raw,
        origin: raw ? { type: isHanja ? 'hanja' : 'loanword', language: isHanja ? 'Hanja' : null, raw, entry_id: candidate.entry_id } : null,
        selection_reason: 'user_selected',
        status: reliable ? 'converted' : 'ambiguous',
    });
}

async function applyCandidateChoice(segmentId, candidateIndex) {
    const seg = state.segments.find(s => s.segment_id === segmentId);
    const candidate = seg && (seg.candidates || [])[candidateIndex];
    if (!candidate) return;
    if ('replacement' in candidate && 'is_reliable' in candidate) {
        selectionGate.cancel();
        state.selectedSegmentId = segmentId;
        applyLocalCandidateToSegment(seg, candidate);
        if (state.userChoices) state.userChoices.set(seg.original, candidate.entry_id);
        for (const other of state.segments) {
            if (other === seg || other.original !== seg.original || other.status !== 'ambiguous') continue;
            const match = (other.candidates || []).find(c => c.entry_id === candidate.entry_id);
            if (match && 'replacement' in match && 'is_reliable' in match) {
                applyLocalCandidateToSegment(other, match);
            }
        }
        renderResult();
        if (!state.sidebarClosed && (state.selectedSegmentId === segmentId || state.sidebarSegment === seg)) {
            state.sidebarSegment = seg;
            if (state.sidebarEntry) renderSidebar(seg);
            lookupEntry(candidate.entry_id, seg);
        }
        return;
    }
    const request = selectionGate.begin();
    const revision = state.inputRevision;
    try {
        const resp = await fetch('/api/select-candidate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: request.signal,
            body: JSON.stringify({segment_id: segmentId, entry_id: candidate.entry_id, original: seg.original})
        });
        if (!resp.ok) throw new Error('Candidate selection failed');
        const data = await resp.json();
        if (!request.isCurrent() || revision !== state.inputRevision || !state.segments.includes(seg)) return;
        Object.assign(seg, {
            display_text: data.display_text, matched_entry_id: data.matched_entry_id,
            origin_raw: data.origin_raw, origin: data.origin,
            selection_reason: 'user_selected', status: data.is_reliable ? 'converted' : 'ambiguous'
        });
        renderResult();
        if (!state.sidebarClosed && (state.selectedSegmentId === segmentId || state.sidebarSegment === seg)) {
            state.sidebarSegment = seg;
            if (state.sidebarEntry) renderSidebar(seg);
            lookupEntry(candidate.entry_id, seg);
        }
    } catch (error) {
        if (!request.isCurrent() || error.name === 'AbortError') return;
        showToast(t('error'));
    }
}

async function loadRawEntry(button) {
    const entry = state.sidebarEntry;
    if (!entry) return;
    const request = rawGate.begin();
    button.disabled = true;
    try {
        const resp = await fetch(`/api/entries/${entry.id}/raw`, { signal: request.signal });
        if (!resp.ok) throw new Error('Raw entry lookup failed');
        const data = await resp.json();
        if (!request.isCurrent() || state.sidebarEntry !== entry || state.sidebarClosed) return;
        entry.raw_json = data;
        const pre = document.getElementById('raw-json');
        if (!pre) return;
        pre.textContent = JSON.stringify(data, null, 2);
        pre.style.display = 'block';
        button.style.display = 'none';
    } catch (error) {
        if (request.isCurrent() && error.name !== 'AbortError') showToast(t('error'));
    } finally {
        button.disabled = false;
    }
}

elSidebarContent.addEventListener('click', event => {
    const cand = event.target.closest('[data-candidate-seg]');
    if (cand) {
        const segId = Number(cand.dataset.candidateSeg);
        const idx = Number(cand.dataset.candidateIdx);
        if (Number.isInteger(segId) && Number.isInteger(idx)) applyCandidateChoice(segId, idx);
        return;
    }
    const pageBtn = event.target.closest('[data-search-page]');
    if (pageBtn) {
        const page = Number(pageBtn.dataset.searchPage);
        if (Number.isInteger(page) && page >= 1 && state.lastSearchQuery) {
            searchDictionary(state.lastSearchQuery, state.lastSearchType || 'written_form', page);
        }
        return;
    }
    const searchWord = event.target.closest('[data-search-word]');
    if (searchWord) {
        const word = searchWord.dataset.searchWord;
        if (word) searchDictionary(word, 'written_form');
        return;
    }
    const reference = event.target.closest('[data-entry-id]');
    if (reference) {
        const id = Number(reference.dataset.entryId);
        if (Number.isSafeInteger(id) && id > 0) lookupEntry(id);
        return;
    }
    const audio = event.target.closest('[data-audio-url]');
    if (audio) {
        const url = DictionaryText.audioUrl(audio.dataset.audioUrl);
        if (url) playAudio(url);
        return;
    }
    const button = event.target.closest('[data-load-raw]');
    if (button) loadRawEntry(button);
});

elSidebarContent.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const target = event.target.closest('[data-candidate-seg], [data-entry-id], [data-search-word]');
    if (!target || target.tagName === 'BUTTON') return;
    event.preventDefault();
    target.click();
});

// Rendering Functions
function getSegmentDisplayText(seg) {
    if (state.showEtymology) {
        if (seg.origin?.raw) return seg.origin.raw;
        const resolved = seg.status === 'converted' || seg.selection_reason === 'user_selected';
        if (resolved && seg.matched_entry_id && seg.origin_raw) return seg.origin_raw;
        if (seg.candidates?.length) {
            const origins = [...new Set(seg.candidates.map(c => c.origin_raw).filter(Boolean))];
            if (origins.length) return origins.join(' / ');
        }
    }
    return seg.display_text;
}

function renderWhitespace(text) {
    if (state.showSpaces) return escapeHTML(text);
    return escapeHTML(text.replace(/[ \t]+/g, ''));
}

function getSegmentClass(seg) {
    let cls = '';
    if (seg.selection_reason === 'user_selected') cls = 'seg-user-selected';
    else if (seg.status === 'converted') cls = 'seg-converted';
    else if (seg.status === 'ambiguous') cls = 'seg-ambiguous';
    else cls = 'seg-kept';

    if (seg.segment_id === state.selectedSegmentId) {
        cls += ' seg-selected';
    }
    return cls;
}

function renderResult() {
    hoveredSegmentEl = null;
    elResult.classList.toggle('highlight-off', !state.showHighlight);

    if (!state.segments || state.segments.length === 0) {
        elResult.innerHTML = '';
        return;
    }

    if (state.layoutMode === 'aligned') {
        let html = '<div class="align-container">';
        state.segments.forEach(seg => {
            const display = getSegmentDisplayText(seg);
            const whitespaceOnly = /^\s+$/.test(seg.original);
            const isPunct = isPunctuationSegment(seg);
            const isKept = seg.status === 'kept';
            const hasDifferentDisplay = display !== seg.original;
            const cls = getSegmentClass(seg);

            if (whitespaceOnly) {
                html += `<span class="whitespace-segment">${renderWhitespace(seg.original)}</span>`;
            } else if (isPunct) {
                html += `<span class="align-single seg-punct">${renderWhitespace(seg.original)}</span>`;
            } else if (isKept && !hasDifferentDisplay) {
                html += `<span class="align-single ${cls}" data-segment-id="${seg.segment_id}" tabindex="0">${renderWhitespace(seg.original)}</span>`;
            } else {
                html += `
                <div class="align-pair ${cls}" data-segment-id="${seg.segment_id}" tabindex="0">
                    <div class="align-original">${renderWhitespace(seg.original)}</div>
                    <div class="align-result">${renderWhitespace(display)}</div>
                </div>`;
            }
        });
        html += '</div>';
        elResult.innerHTML = html;
    } else {
        const showOriginal = state.layoutMode === 'original';
        let htmlResult = `<div class="split-box"><div class="split-label">${escapeHTML(showOriginal ? t('originalText') : t('mixedText'))}</div><div class="split-text">`;
        state.segments.forEach(seg => {
            const display = getSegmentDisplayText(seg);
            const isPunct = isPunctuationSegment(seg);
            const cls = `seg ${getSegmentClass(seg)}`;
            const text = showOriginal ? seg.original : display;
            if (/^\s+$/.test(seg.original)) {
                htmlResult += `<span class="whitespace-segment">${renderWhitespace(text)}</span>`;
            } else if (isPunct) {
                htmlResult += `<span class="seg seg-kept seg-punct">${renderWhitespace(text)}</span>`;
            } else {
                htmlResult += `<span class="${cls}" data-segment-id="${seg.segment_id}" tabindex="0">${renderWhitespace(text)}</span>`;
            }
        });
        htmlResult += '</div></div>';
        elResult.innerHTML = `<div class="split-container">${htmlResult}</div>`;
    }
}

function renderSidebar(segmentData = null) {
    const entry = state.sidebarEntry;
    if (!entry) return;

    const safe = escapeHTML;
    const rich = value => DictionaryText.render(value, entry.references || {});
    let html = `<div class="entry-header">`;

    // Title and badges
    const posLocalized = localizePOS(entry.part_of_speech);
    const levelLocalized = localizeLevel(entry.vocabulary_level);

    html += `<div class="entry-title">${safe(entry.written_form)}`;
    if (entry.homonym_number) html += `<span class="homonym-badge" title="동음이의어 번호">${entry.homonym_number}</span>`;
    if (entry.part_of_speech) html += `<span class="pos-badge">${safe(posLocalized)}</span>`;
    if (entry.vocabulary_level) html += `<span class="level-badge">${safe(levelLocalized)}</span>`;
    html += `</div>`;

    // Meta chips with category translations
    const meta = META_LABELS[state.language] || META_LABELS.zh;
    html += `<div class="entry-meta-chips"><span class="entry-meta-chip">${safe(meta.id)}: ${entry.id}</span>`;
    if (entry.lexical_unit) {
        const unitTrans = window.categoryI18n ? window.categoryI18n.localizeLexicalUnit(entry.lexical_unit, state.language) : (entry.lexical_unit === '단어' ? meta.word : entry.lexical_unit);
        html += `<span class="entry-meta-chip">${safe(meta.unit)}: ${safe(unitTrans)}</span>`;
    }
    for (const category of entry.semantic_categories || (entry.semantic_category ? [entry.semantic_category] : [])) {
        const semTrans = window.categoryI18n ? window.categoryI18n.localizeSemanticCategory(category, state.language) : category;
        html += `<span class="entry-meta-chip">${safe(meta.semantic)}: ${safe(semTrans)}</span>`;
    }
    for (const category of entry.subject_categories || (entry.subject_category ? [entry.subject_category] : [])) {
        const subTrans = window.categoryI18n ? window.categoryI18n.localizeSubjectCategory(category, state.language) : category;
        html += `<span class="entry-meta-chip">${safe(meta.subject)}: ${safe(subTrans)}</span>`;
    }
    html += `</div>`;

    // Pronunciation & Sound
    for (const form of (entry.word_forms || []).flatMap(w => [w, ...(w.sub_forms || [])])) {
        const variants = form.pronunciation_variants || [{pronunciation: form.pronunciation, sound_url: form.sound_url}];
        if (!variants.some(v => v.pronunciation || v.sound_url)) continue;
        html += `<div class="pronunciation-box">${form.written_form ? `<span>${safe(form.written_form)}</span>` : ''}`;
        for (const variant of variants) {
            const url = DictionaryText.audioUrl(variant.sound_url);
            html += `<span class="pronunciation-variant">${variant.pronunciation ? `[${safe(variant.pronunciation)}]` : ''}`;
            if (url) html += `<button type="button" class="audio-btn" data-audio-url="${safe(url)}" title="발음 듣기">🔊</button>`;
            html += '</span>';
        }
        html += '</div>';
    }

    // Origin Box
    if (entry.origin_raw) {
        html += `
        <div class="origin-box">
            <div>
                <div class="origin-label">${safe(t('origin'))}</div>
                <strong>${safe(entry.origin_raw)}</strong>
            </div>
        </div>`;
    }
    html += `</div>`;

    // Candidates list if the user clicked a segment with choices
    if (segmentData && segmentData.candidates && segmentData.candidates.length > 0) {
        html += `<div class="candidates-section">`;
        html += `<h4>${safe(t('candidates'))}: "${safe(segmentData.original)}"</h4>`;

        segmentData.candidates.forEach((cand, idx) => {
            const isSelected = (segmentData.status === 'converted' || segmentData.selection_reason === 'user_selected') && segmentData.matched_entry_id === cand.entry_id;
            const candPOS = localizePOS(cand.part_of_speech);
            html += `
            <div class="candidate-card ${isSelected ? 'active' : ''}" tabindex="0" role="button" data-candidate-seg="${segmentData.segment_id}" data-candidate-idx="${idx}">
                <div>
                    <span class="candidate-hanja">${safe(cand.replacement || cand.origin_raw || cand.written_form)}</span>
                    ${cand.origin_raw ? `<span style="margin-left:6px; color:var(--text-muted)">(${safe(cand.origin_raw)})</span>` : ''}
                </div>
                <div class="candidate-meta">
                    ${cand.part_of_speech ? `<span>${safe(candPOS)}</span>` : ''}
                    ${isSelected ? ` <strong style="color:var(--primary)">✓ ${safe(t('selected'))}</strong>` : ''}
                </div>
            </div>`;
        });
        html += `</div>`;
    }

    // Senses List with language priority & fallback notice
    if (entry.senses && entry.senses.length > 0) {
        html += `<div style="margin-top:16px;">`;
        html += `<h4 style="font-size:0.95rem; margin-bottom:10px; color:var(--primary);">${safe(t('definitions'))}</h4>`;

        entry.senses.forEach((sense, idx) => {
            const preferred = preferredEquivalent(sense);
            let displayedDefinition = '';
            let hasNoTranslation = false;

            if (state.language === 'ko') {
                displayedDefinition = sense.definition;
            } else if (preferred && preferred.definition) {
                displayedDefinition = preferred.definition;
            } else {
                hasNoTranslation = true;
                displayedDefinition = sense.definition;
            }

            html += `<div class="sense-item">`;
            html += `<div class="sense-def"><span class="sense-num">${sense.sense_number || (idx + 1)}.</span> `;
            if (hasNoTranslation && t('noTranslationNotice')) {
                html += `<span class="no-translation-notice">${safe(t('noTranslationNotice'))} </span>`;
            }
            html += `${rich(displayedDefinition)}</div>`;

            if (preferred?.lemma) html += `<div class="sense-pattern">${rich(preferred.lemma)}</div>`;

            if (state.language === 'ko') {
                for (const pattern of sense.syntactic_patterns || (sense.syntactic_pattern ? [sense.syntactic_pattern] : [])) {
                    html += `<div class="sense-pattern">${rich(pattern)}</div>`;
                }
            }
            if (state.language === 'ko' && sense.annotation) {
                html += `<div style="font-size:0.82rem; color:#555; margin-bottom:4px;">${safe(m('reference'))}: ${safe(sense.annotation)}</div>`;
            }

            const examples = sense.examples || [];
            const phrases = examples.filter(ex => ex.example_type === '구');
            const sentences = examples.filter(ex => ex.example_type === '문장');
            const dialogues = examples.filter(ex => ex.example_type === '대화');
            const otherExamples = examples.filter(ex => ex.example_type !== '구' && ex.example_type !== '문장' && ex.example_type !== '대화');

            if (sense.definition || examples.length) {
                const labels = EXAMPLE_LABELS[state.language] || EXAMPLE_LABELS.zh;
                html += `<div class="korean-info-box">`;
                if (sense.definition) html += `<div class="korean-info-section"><div class="korean-info-title">${safe(m('koreanDefinition'))}</div>${rich(sense.definition)}</div>`;
                if (phrases.length) {
                    html += `<div class="korean-info-section"><div class="korean-info-title">${safe(labels.phrase)}</div><ul class="examples-list">`;
                    phrases.forEach(ex => { html += `<li>${safe(ex.example)}</li>`; });
                    html += `</ul></div>`;
                }
                if (sentences.length || otherExamples.length) {
                    html += `<div class="korean-info-section"><div class="korean-info-title">${safe(labels.sentence)}</div><ul class="examples-list">`;
                    sentences.concat(otherExamples).forEach(ex => { html += `<li>${safe(ex.example)}</li>`; });
                    html += `</ul></div>`;
                }
                if (dialogues.length) {
                    const dialogueGroups = new Map();
                    dialogues.forEach(ex => {
                        const gid = ex.group_index != null ? ex.group_index : `d_${Math.random()}`;
                        if (!dialogueGroups.has(gid)) dialogueGroups.set(gid, []);
                        dialogueGroups.get(gid).push(ex);
                    });

                    html += `<div class="korean-info-section"><div class="korean-info-title">${safe(labels.dialogue || '대화')}</div><div class="dialogues-container">`;
                    const speakers = ['가', '나', '다', '라', '마'];
                    dialogueGroups.forEach(group => {
                        group.sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));
                        html += `<div class="dialogue-card">`;
                        group.forEach((ex, sidx) => {
                            const speaker = speakers[sidx] || `${sidx + 1}`;
                            const hasSpeaker = /^[가-힣A-Za-z0-9]+:/.test(ex.example.trim());
                            html += `<div class="dialogue-line">${hasSpeaker ? '' : `<span class="dialogue-speaker">${safe(speaker)}:</span>`}${safe(ex.example)}</div>`;
                        });
                        html += `</div>`;
                    });
                    html += `</div></div>`;
                }
                html += `</div>`;
            }

            if (sense.relations && sense.relations.length > 0) {
                html += `<div class="sense-relations"><span class="relation-group-label">${safe(t('relationsTitle'))}:</span>`;
                sense.relations.forEach(rel => {
                    const relLabel = window.categoryI18n ? window.categoryI18n.localizeRelationType(rel.relation_type, state.language) : (rel.relation_type || '');
                    const targetId = Number(rel.target_entry_id);
                    const attr = Number.isSafeInteger(targetId) && targetId > 0
                        ? `data-entry-id="${targetId}"`
                        : `data-search-word="${safe(rel.target_lemma || '')}"`;
                    const hom = rel.target_homonym_number && rel.target_homonym_number !== '0' ? `<sup>${safe(rel.target_homonym_number)}</sup>` : '';
                    html += `<button type="button" class="relation-chip" ${attr}>${safe(rel.target_lemma || '')}${hom}<span class="relation-chip-type">(${safe(relLabel)})</span></button>`;
                });
                html += `</div>`;
            }

            html += `</div>`;
        });
        html += `</div>`;
    }

    // Related Forms with relation type translation
    if (entry.related_forms && entry.related_forms.length > 0) {
        html += `<div style="margin-top:16px; font-size:0.85rem;">`;
        html += `<h4 style="font-size:0.9rem; margin-bottom:6px; color:var(--primary);">${safe(t('dictionary'))}</h4>`;
        html += `<div style="display:flex; flex-wrap:wrap; gap:6px;">`;
        entry.related_forms.forEach(rf => {
            const relLocalized = window.categoryI18n ? window.categoryI18n.localizeRelationType(rf.relation_type, state.language) : rf.relation_type;
            html += `<span style="background:#eee; padding:2px 8px; border-radius:4px; cursor:pointer;" tabindex="0" role="button" data-search-word="${safe(rf.written_form)}">${safe(rf.written_form)} (${safe(relLocalized)})</span>`;
        });
        html += `</div></div>`;
    }

    // Raw JSON expandable
    html += `
        <div style="margin-top: 24px; text-align: center; border-top: 1px solid #eee; padding-top: 14px;">
            <button data-load-raw>${safe(t('details'))}</button>
            <pre id="raw-json" style="display:none; text-align:left; background:#f5f5f5; padding:10px; border-radius:4px; overflow-x:auto; font-size:0.75rem; margin-top:10px; max-height:300px;">${entry.raw_json ? safe(JSON.stringify(entry.raw_json, null, 2)) : ''}</pre>
        </div>
    `;

    elSidebarContent.innerHTML = html;
}

function renderSearchResults(data) {
    if (!data.results || data.results.length === 0) {
        elSidebarContent.innerHTML = `<div style="padding:30px; text-align:center; color:var(--text-muted)">${escapeHTML(m('noResults'))}</div>`;
        return;
    }

    let html = `<div style="margin-bottom:12px; font-size:0.88rem; color:var(--text-muted);">${escapeHTML(m('results'))}: <strong>${data.total}</strong></div>`;

    data.results.forEach(res => {
        const posTrans = localizePOS(res.part_of_speech);
        const previewText = state.language === 'ko'
            ? (res.definition_preview || '')
            : (res.translated_preview || res.translated_lemma || res.definition_preview || '');
        html += `
            <div class="search-result-item" tabindex="0" role="button" data-entry-id="${res.id}">
                <div style="font-size: 1.15rem; font-family:'Noto Serif KR', serif; font-weight:600; color: var(--primary);">
                    ${escapeHTML(res.written_form)}
                    ${res.homonym_number ? `<span class="homonym-badge">${res.homonym_number}</span>` : ''}
                    ${res.part_of_speech ? `<span class="pos-badge">${escapeHTML(posTrans)}</span>` : ''}
                </div>
                ${res.origin_raw ? `<div style="font-family: 'Noto Serif KR', serif; color:#e65100; font-size:0.95rem; margin-top:2px;">${escapeHTML(res.origin_raw)}</div>` : ''}
                ${previewText ? `<div class="search-preview">${DictionaryText.render(previewText)}</div>` : ''}
            </div>
        `;
    });

    const pageSize = data.page_size || 20;
    const totalPages = Math.ceil((data.total || 0) / pageSize);
    if (totalPages > 1) {
        const page = data.page || 1;
        html += `
            <div class="search-pagination">
                <button type="button" data-search-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>${escapeHTML(t('prevPage'))}</button>
                <span>${page} / ${totalPages}</span>
                <button type="button" data-search-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}>${escapeHTML(t('nextPage'))}</button>
            </div>
        `;
    }

    elSidebarContent.innerHTML = html;
}

// Audio Player with Error Handling
function playAudio(url) {
    try {
        const audio = new Audio(url);
        audio.play().catch(err => {
            console.warn('Audio playback failed:', err);
            showToast(t('audioError'));
        });
    } catch (e) {
        showToast(t('audioError'));
    }
}

// Highlight & Selection synchronization
function selectSegment(segmentId) {
    elResult.querySelectorAll('.seg-selected').forEach(el => el.classList.remove('seg-selected'));

    state.selectedSegmentId = segmentId;

    if (segmentId !== null) {
        elResult.querySelectorAll(`[data-segment-id="${segmentId}"]`).forEach(el => el.classList.add('seg-selected'));
    }
}

function clearSelection() {
    if (document.activeElement && elResult.contains(document.activeElement) && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
    }
    selectSegment(null);
    selectionGate.cancel();
    if (state.sidebarSegment !== null) {
        state.sidebarSegment = null;
        if (!state.sidebarClosed && state.sidebarEntry) renderSidebar(null);
    }
    if (window.innerWidth <= 768 && elSidebar.classList.contains('open')) {
        elSidebar.classList.remove('open');
        state.sidebarOpen = false;
    }
}

function openSidebar() {
    state.sidebarClosed = false;
    state.sidebarOpen = true;
    elSidebar.classList.remove('closed');
    elSidebar.removeAttribute('aria-hidden');
    elSidebar.inert = false;
    if (window.innerWidth <= 768) {
        elSidebar.classList.add('open');
    }
}

function closeSidebar() {
    sidebarGate.cancel();
    rawGate.cancel();
    selectionGate.cancel();
    state.sidebarClosed = true;
    state.sidebarOpen = false;
    state.currentRequestedEntryId = null;
    elSidebar.classList.add('closed');
    elSidebar.classList.remove('open');
    elSidebar.setAttribute('aria-hidden', 'true');
    elSidebar.inert = true;
    selectSegment(null);
}

function copyResult() {
    const text = state.segments
        .map(s => getSegmentDisplayText(s))
        .join('');

    if (!text) {
        showToast(t('copyEmpty'));
        return;
    }

    navigator.clipboard.writeText(text).then(() => {
        showToast(t('copied'));
    }).catch(() => {
        showToast(t('copyFailed'));
    });
}

function showToast(msg) {
    const toast = document.getElementById('toast');
    toast.textContent = msg;
    toast.classList.add('show');
    setTimeout(() => {
        toast.classList.remove('show');
    }, 2200);
}

// Responsive handling
window.addEventListener('resize', () => {
    if (window.innerWidth > 768) {
        elSidebar.classList.remove('open');
    } else if (state.sidebarOpen && !state.sidebarClosed) {
        elSidebar.classList.add('open');
    }
    adjustFooterAndToolbarForSpace();
});

// Initialize editable example text and convert it immediately
window.addEventListener('DOMContentLoaded', () => {
    LanguageRoutes.remember(state.language);
    applyLanguage();
    fetchDictVersion();
    let initialText = null;
    try { initialText = localStorage.getItem('ui-draft-text'); } catch (_) {}
    elInput.value = initialText !== null ? initialText : '나라의 말이 중국과 달라 문자와 서로 통하지 아니하므로';
    state.inputText = elInput.value;
    state.segments = [];
    state.lastProcessingMs = null;
    state.conversionError = null;
    state.isConverting = state.inputText.trim().length > 0;
    renderResult();
    updateFooterStats();
    if (state.isConverting) convertText(state.inputText);
});
