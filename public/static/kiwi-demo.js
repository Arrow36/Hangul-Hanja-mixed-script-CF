const worker = new Worker('/static/kiwi-worker.js', { type: 'module' });
const status = document.getElementById('status');
const run = document.getElementById('run');
const output = document.getElementById('output');
let id = 0;
worker.onmessage = event => {
  if (event.data.type === 'progress') return;
  if (!event.data.ok) { status.textContent = 'Kiwi failed: ' + JSON.stringify(event.data.error); return; }
  if (event.data.tokens) output.textContent = event.data.tokens.map(t => `${t.form}\t${t.tag}\t${t.start}\t${t.len}`).join('\n');
  else { status.textContent = 'Kiwi ready'; run.disabled = false; run.click(); }
};
worker.onerror = event => { status.textContent = 'Kiwi worker failed: ' + event.message; };
run.onclick = () => worker.postMessage({ id: ++id, type: 'tokenize', text: document.getElementById('input').value });
worker.postMessage({ id: ++id, type: 'init' });
