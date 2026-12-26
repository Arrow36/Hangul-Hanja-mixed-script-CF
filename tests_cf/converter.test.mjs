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

test('determiner -적 compounds, adverbs (MAG), and mixed nouns preserve Hanja and suffixes', async () => {
  const text = '시대적 간절히 대개 청바지';
  const tokens = [
    { form: '시대', tag: 'NNG', start: 0, len: 2 },
    { form: '적', tag: 'XSN', start: 2, len: 1 },
    { form: '간절히', tag: 'MAG', start: 4, len: 3 },
    { form: '대개', tag: 'MAG', start: 8, len: 2 },
    { form: '청바지', tag: 'NNG', start: 11, len: 3 },
  ];
  const mockCandidates = {
    '시대적': [{ entry_id: 1, written_form: '시대적', origin_raw: '時代的', replacement: '時代的', replacement_type: 'pure_hanja', is_reliable: 1, part_of_speech: '관형사', vocabulary_level: '고급', homonym_number: 0 }],
    '간절히': [{ entry_id: 2, written_form: '간절히', origin_raw: '懇切히', replacement: '懇切', replacement_type: 'mixed', is_reliable: 1, part_of_speech: '부사', vocabulary_level: '고급', homonym_number: 0 }],
    '대개': [{ entry_id: 3, written_form: '대개', origin_raw: '大槪', replacement: '大槪', replacement_type: 'pure_hanja', is_reliable: 1, part_of_speech: '부사', vocabulary_level: '중급', homonym_number: 0 }],
    '청바지': [{ entry_id: 4, written_form: '청바지', origin_raw: '靑바지', replacement: '靑', replacement_type: 'mixed', is_reliable: 1, part_of_speech: '명사', vocabulary_level: '초급', homonym_number: 0 }],
  };
  const segments = await convert(
    text,
    tokens,
    async words => Object.fromEntries(words.map(w => [w, mockCandidates[w] ?? []])),
    collocations,
    async words => Object.fromEntries(words.map(w => [w, []])),
    { skipOrigins: true }
  );
  assert.equal(segments.map(s => s.display_text).join(''), '時代的 懇切히 大槪 靑바지');
});
