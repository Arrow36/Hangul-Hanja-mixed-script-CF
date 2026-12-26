const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '../public/static', name), 'utf8');
const app = read('app.js');
function harness() {
    const pending = [];
    const ctx = {
        AbortController, console,
        state: {sidebarClosed:false, inputRevision:0, selectedSegmentId:0, segments:[], userChoices:new Map()},
        elSidebarContent:{}, openSidebar(){ctx.state.sidebarClosed=false;},
        m:x=>x,t:x=>x,showToast(){},renderResult(){},
        renderSearchResults(data){ctx.rendered=data.query;},
        renderSidebar(data){ctx.rendered='entry:'+ctx.state.sidebarEntry.id;},
        fetch(url,options){return new Promise(resolve=>pending.push({url,options,resolve}));},
    };
    vm.createContext(ctx);
    vm.runInContext(read('requests.js')+'\nconst sidebarGate=new RequestGate(), selectionGate=new RequestGate(), rawGate=new RequestGate();',ctx);
    vm.runInContext(app.slice(app.indexOf('async function lookupEntry('),app.indexOf('async function loadRawEntry(')),ctx);
    return {ctx,pending,respond(i,data){pending[i].resolve({ok:true,json:async()=>data});}};
}

test('late search never replaces a newer search', async()=>{
    const h=harness();const old=h.ctx.searchDictionary('old'),fresh=h.ctx.searchDictionary('new');
    h.respond(1,{query:'new'});await fresh;h.respond(0,{query:'old'});await old;
    assert.equal(h.ctx.rendered,'new');assert.equal(h.pending[0].options.signal.aborted,true);
});
test('search and entry lookup share a generation', async()=>{
    const h=harness();const search=h.ctx.searchDictionary('old'),entry=h.ctx.lookupEntry(2);
    h.respond(1,{id:2});await entry;h.respond(0,{query:'old'});await search;
    assert.equal(h.ctx.rendered,'entry:2');
});
test('guard runs after a slow response body, not just headers',async()=>{
    const h=harness();let body;
    const old=h.ctx.lookupEntry(1);
    h.pending[0].resolve({ok:true,json:()=>new Promise(resolve=>body=resolve)});
    await Promise.resolve();await Promise.resolve();
    const fresh=h.ctx.lookupEntry(2);h.respond(1,{id:2});await fresh;
    body({id:1});await old;assert.equal(h.ctx.rendered,'entry:2');
});
test('closing then reopening does not revive an old search',async()=>{
    const h=harness();const old=h.ctx.searchDictionary('old');
    vm.runInContext('sidebarGate.cancel()',h.ctx);h.ctx.state.sidebarClosed=false;
    h.respond(0,{query:'old'});await old;assert.equal(h.ctx.rendered,undefined);
});
test('candidate result is discarded after input changes',async()=>{
    const h=harness();const segment={segment_id:0,original:'발전',display_text:'발전',candidates:[{entry_id:2}]};
    h.ctx.state.segments=[segment];const request=h.ctx.applyCandidateChoice(0,0);
    h.ctx.state.inputRevision++;
    h.respond(0,{display_text:'發展',matched_entry_id:2,is_reliable:true});await request;
    assert.equal(segment.display_text,'발전');assert.equal(h.pending.length,1);
});
test('candidate result is discarded after segments are replaced',async()=>{
    const h=harness();const old={segment_id:0,original:'발전',display_text:'발전',candidates:[{entry_id:2}]};
    h.ctx.state.segments=[old];const request=h.ctx.applyCandidateChoice(0,0);
    h.ctx.state.segments=[{segment_id:0,original:'경제'}];
    h.respond(0,{display_text:'發展',matched_entry_id:2,is_reliable:true});await request;
    assert.equal(old.display_text,'발전');assert.equal(h.pending.length,1);
});
test('full candidate resolves locally in 0ms and propagates to matching ambiguous segments', async () => {
    const h = harness();
    const candA = { entry_id: 10, written_form: '사과', origin_raw: '沙果', replacement: '沙果', is_reliable: 1 };
    const candB = { entry_id: 11, written_form: '사과', origin_raw: '謝過', replacement: '謝過', is_reliable: 1 };
    const seg0 = { segment_id: 0, original: '사과', display_text: '사과', status: 'ambiguous', candidates: [candA, candB] };
    const seg1 = { segment_id: 1, original: '사과', display_text: '사과', status: 'ambiguous', candidates: [candA, candB] };
    h.ctx.state.segments = [seg0, seg1];
    await h.ctx.applyCandidateChoice(0, 1);
    assert.equal(h.pending.length, 1);
    assert.equal(h.pending[0].url, '/api/entries/11');
    assert.equal(h.ctx.state.selectedSegmentId, 0);
    assert.equal(seg0.display_text, '謝過');
    assert.equal(seg0.status, 'converted');
    assert.equal(seg1.display_text, '謝過');
    assert.equal(seg1.status, 'converted');
    assert.equal(h.ctx.state.userChoices.get('사과'), 11);

    // Clicking another candidate afterwards keeps selection and updates sidebar lookup
    await h.ctx.applyCandidateChoice(0, 0);
    assert.equal(h.pending.length, 2);
    assert.equal(h.pending[1].url, '/api/entries/10');
    assert.equal(h.ctx.state.selectedSegmentId, 0);
    assert.equal(seg0.display_text, '沙果');
    assert.equal(seg0.matched_entry_id, 10);
});
test('explicit /kr overrides saved language and navigation preserves URL details',()=>{
    const ctx={location:{pathname:'/kr',search:'?source=share',hash:'#text',protocol:'https:'},navigator:{languages:['en-US']},localStorage:{getItem:()=> 'zh',setItem(){}},document:{},history:{pushState(_a,_b,url){ctx.url=url;}}};
    vm.createContext(ctx);vm.runInContext(read('languages.js'),ctx);
    assert.equal(vm.runInContext('LanguageRoutes.initialLanguage()',ctx),'ko');
    vm.runInContext("LanguageRoutes.navigate('en')",ctx);
    assert.equal(ctx.url,'/en?source=share#text');assert.match(ctx.document.cookie,/ui-language=en/);
    assert.match(ctx.document.cookie,/Secure/);
});
test('selectSegment clears previous selection after re-render and clearSelection resets state', () => {
    const elements = [0, 1].map(id => {
        const classes = new Set();
        return {
            dataset: { segmentId: String(id) },
            classList: {
                add: c => classes.add(c),
                remove: c => classes.delete(c),
                contains: c => classes.has(c),
            },
        };
    });
    const elResult = {
        contains: () => false,
        querySelectorAll(selector) {
            if (selector === '.seg-selected') return elements.filter(el => el.classList.contains('seg-selected'));
            const m = /\[data-segment-id="(\d+)"\]/.exec(selector);
            return m ? elements.filter(el => el.dataset.segmentId === m[1]) : [];
        },
    };
    const ctx = {
        elResult,
        elSidebar: { classList: { contains: () => false, remove() {} } },
        window: { innerWidth: 1280 },
        document: { activeElement: null },
        selectionGate: { cancel() {} },
        state: { selectedSegmentId: null, sidebarSegment: { segment_id: 0 }, sidebarClosed: false, sidebarEntry: { id: 1 }, sidebarOpen: true },
        renderSidebar() { ctx.sidebarCleared = true; },
    };
    vm.createContext(ctx);
    vm.runInContext(app.slice(app.indexOf('function selectSegment('), app.indexOf('function openSidebar(')), ctx);

    ctx.selectSegment(0);
    assert.equal(elements[0].classList.contains('seg-selected'), true);
    // Simulate renderResult() replacing DOM nodes while keeping seg 0's .seg-selected class
    elements[0].classList.add('seg-selected');
    ctx.selectSegment(1);
    assert.equal(elements[0].classList.contains('seg-selected'), false);
    assert.equal(elements[1].classList.contains('seg-selected'), true);

    ctx.clearSelection();
    assert.equal(ctx.state.selectedSegmentId, null);
    assert.equal(elements[1].classList.contains('seg-selected'), false);
    assert.equal(ctx.state.sidebarSegment, null);
    assert.equal(ctx.sidebarCleared, true);
});
test('lookupEntry without segmentData and searchDictionary clear active text selection', async () => {
    const h = harness();
    const cleared = [];
    h.ctx.selectSegment = id => cleared.push(id);
    const entryReq = h.ctx.lookupEntry(99);
    h.respond(0, { id: 99 });
    await entryReq;
    const searchReq = h.ctx.searchDictionary('경제');
    h.respond(1, { query: '경제', total: 0, results: [] });
    await searchReq;
    const keepReq = h.ctx.searchDictionary('하늘', 'written_form', 1, true);
    h.respond(2, { query: '하늘', total: 0, results: [] });
    await keepReq;
    assert.deepEqual(cleared, [null, null]);
});
