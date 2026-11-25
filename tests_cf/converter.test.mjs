import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { convert, populateOrigins } from './converter.bundle.mjs';

const cases = JSON.parse(fs.readFileSync(new URL('./regression.json', import.meta.url), 'utf8'));
const collocations = JSON.parse(fs.readFileSync(new URL('../public/static/collocations.json', import.meta.url), 'utf8'));

test('fixed-token examples preserve text spans and exactly match Python output', async () => {
  assert.ok(cases.length >= 42, 'regression corpus shrank');
  const differences = [];
  for (const item of cases) {
    const segments = await convert(item.text, item.tokens, async words =>
      Object.fromEntries(words.map(word => [word, item.candidates[word] ?? []])), collocations,
      async words => Object.fromEntries(words.map(word => [word, []])));
    assert.equal(segments.map(s => s.original).join(''), item.text, `offset preservation: ${item.text}`);
    const display = segments.map(s => s.display_text).join('');
    if (display !== item.python_display) differences.push({ input:item.text, python:item.python_display, cloudflare:display });
  }
  fs.writeFileSync(new URL('./differences.json', import.meta.url), JSON.stringify(differences,null,2));
  console.log(`Python/TS display matches: ${cases.length-differences.length}/${cases.length}`);
  assert.deepEqual(differences, [], 'fixed-token conversion parity regressed');
});

test('skipOrigins defers origin lookup and populateOrigins fills origins identically', async () => {
  const tokens = [{ form: '하늘', tag: 'NNG', start: 0, len: 2 }];
  let originCalls = 0;
  const originFn = async (words) => {
    originCalls++;
    return Object.fromEntries(words.map(w => [w, w === '하늘' ? [{ entry_id: 101, origin_raw: null }] : []]));
  };

  const deferred = await convert('하늘', tokens, async () => ({}), collocations, originFn, { skipOrigins: true });
  assert.equal(originCalls, 0);
  assert.equal(deferred[0].origin, null);

  const updated = await populateOrigins(deferred, originFn);
  assert.equal(updated, true);
  assert.equal(originCalls, 1);
  assert.deepEqual(deferred[0].origin, { type: 'native', language: 'Korean', raw: '고유어', entry_id: 101 });

  const immediate = await convert('하늘', tokens, async () => ({}), collocations, originFn);
  assert.deepEqual(deferred, immediate);
});
