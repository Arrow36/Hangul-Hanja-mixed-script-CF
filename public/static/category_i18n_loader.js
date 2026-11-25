// Lazy per-language loader for category and fixed-enum translations.
(() => {
    const loaded = Object.create(null);
    const inflight = Object.create(null);
    const SUPPORTED = new Set(['en', 'zh', 'ja', 'fr', 'es', 'ru', 'vi', 'id', 'mn', 'ar', 'th']);

    function targetLang(lang) {
        if (!lang || lang === 'ko') return null;
        return SUPPORTED.has(lang) ? lang : 'zh';
    }

    async function ensure(lang) {
        const target = targetLang(lang);
        if (!target || loaded[target]) return;
        if (inflight[target]) return inflight[target];
        inflight[target] = fetch(`/static/i18n/category-${target}.json`)
            .then(resp => (resp.ok ? resp.json() : null))
            .then(data => {
                if (data && typeof data === 'object') loaded[target] = data;
            })
            .catch(() => undefined)
            .finally(() => {
                delete inflight[target];
            });
        return inflight[target];
    }

    function localizeSemanticCategory(catStr, lang) {
        if (!catStr || typeof catStr !== 'string') return '';
        const target = targetLang(lang);
        if (!target) return catStr;
        const langMap = loaded[target]?.categories || loaded.zh?.categories;
        if (!langMap) return catStr;
        return catStr.split(' > ').map(p => langMap[p.trim()] || p.trim()).join(' > ');
    }

    function localizeSubjectCategory(catStr, lang) {
        if (!catStr || typeof catStr !== 'string') return '';
        const target = targetLang(lang);
        if (!target) return catStr;
        const langMap = loaded[target]?.categories || loaded.zh?.categories;
        if (!langMap) return catStr;
        const trimmed = catStr.trim();
        if (langMap[trimmed]) return langMap[trimmed];
        if (trimmed.includes(' > ')) {
            return trimmed.split(' > ').map(p => langMap[p.trim()] || p.trim()).join(' > ');
        }
        return trimmed;
    }

    function localizeEnum(group, key, lang) {
        if (!key) return '';
        const target = targetLang(lang);
        if (!target) return key;
        return loaded[target]?.enums?.[group]?.[key] || loaded.zh?.enums?.[group]?.[key] || key;
    }

    globalThis.categoryI18n = {
        ensure,
        localizeSemanticCategory,
        localizeSubjectCategory,
        localizeLexicalUnit: (unitStr, lang) => localizeEnum('lexical_unit', unitStr, lang),
        localizePOS: (posStr, lang) => localizeEnum('pos', posStr, lang),
        localizeLevel: (levelStr, lang) => localizeEnum('level', levelStr, lang),
        localizeRelationType: (relStr, lang) => localizeEnum('relation_type', relStr, lang),
        localizeExampleType: (exStr, lang) => localizeEnum('example_type', exStr, lang),
    };
})();
