import test from 'node:test';
import assert from 'node:assert/strict';
import { search, entryDetail } from './db.bundle.mjs';

function createMockDb(handler) {
  let batchCalls = 0;
  return {
    get batchCalls() { return batchCalls; },
    prepare(sql) {
      return {
        sql,
        params: [],
        bind(...params) {
          return { sql, params };
        },
      };
    },
    async batch(statements) {
      batchCalls++;
      return statements.map(stmt => ({ results: handler(stmt.sql, stmt.params ?? []) }));
    },
  };
}

test('search executes count and paginated query with translated preview in a single D1 batch', async () => {
  const db = createMockDb((sql, params) => {
    if (sql.includes('SELECT count(*)')) return [{ n: 12 }];
    if (sql.includes('FROM entries WHERE')) {
      assert.equal(params[0], '중국어');
      assert.equal(params[1], '중국어');
      assert.equal(params[2], '경제');
      return [{ id: 1, target_code: 100, written_form: '경제', homonym_number: 1, part_of_speech: '명사', origin_raw: '經濟', vocabulary_level: '초급', definition_preview: '재화...', translated_lemma: '经济', translated_preview: '以最少费用获得最大效果的活动。' }];
    }
    return [];
  });

  const res = await search(db, '경제', 'written_form', 2, 10, 'zh');
  assert.equal(db.batchCalls, 1);
  assert.equal(res.total, 12);
  assert.equal(res.page, 2);
  assert.equal(res.page_size, 10);
  assert.equal(res.results.length, 1);
  assert.equal(res.results[0].translated_lemma, '经济');
});

test('entryDetail fetches entry and all nested children in 1 batch when matched by id', async () => {
  const db = createMockDb((sql, params) => {
    if (sql.includes('FROM entries')) {
      return [{ id: 85442, target_code: 90001, written_form: '밀착시키다', semantic_category: 'a', subject_category: 'x' }];
    }
    if (sql.includes('FROM entry_compatibility')) {
      assert.equal(params[0], 85442);
      return [{ data_json: JSON.stringify({ semantic_categories: ['a', 'b'], subject_categories: ['x', 'y'], syntactic_patterns: { '1': ['p1', 'p2'] }, references: { '601450': 600228 } }) }];
    }
    if (sql.includes('FROM equivalents')) return [{ id: 20, sense_id: 10, language: '중국어', lemma: '密着' }];
    if (sql.includes('FROM sense_examples')) return [{ id: 30, sense_id: 10, example: '예문' }];
    if (sql.includes('FROM sense_relations')) return [{ id: 40, sense_id: 10, relation_type: '반대말', target_entry_id: '100', target_lemma: '분리' }];
    if (sql.includes('FROM senses')) return [{ id: 10, entry_id: 85442, sense_number: '1', definition: 'def', syntactic_pattern: 'p1' }];
    if (sql.includes('FROM form_representations')) return [{ id: 70, word_form_id: 60, pronunciation: '밀착씨켜' }];
    if (sql.includes('FROM word_forms')) return [{ id: 60, entry_id: 85442, written_form: '밀착시켜' }];
    if (sql.includes('FROM related_forms')) return [{ id: 80, entry_id: 85442, written_form: '밀착되다' }];
    return [];
  });

  const detail = await entryDetail(db, 85442);
  assert.equal(db.batchCalls, 1);
  assert.ok(detail);
  assert.equal(detail.raw_json, null);
  assert.deepEqual(detail.semantic_categories, ['a', 'b']);
  assert.deepEqual(detail.subject_categories, ['x', 'y']);
  assert.deepEqual(detail.references, { '601450': 600228 });
  assert.equal(detail.senses.length, 1);
  assert.deepEqual(detail.senses[0].syntactic_patterns, ['p1', 'p2']);
  assert.equal(detail.senses[0].equivalents.length, 1);
  assert.equal(detail.senses[0].examples.length, 1);
  assert.equal(detail.senses[0].relations.length, 1);
  assert.deepEqual(detail.senses[0].multimedia, []);
  assert.equal(detail.word_forms[0].sub_forms.length, 1);
  assert.equal(detail.related_forms.length, 1);
});

test('entryDetail falls back to second batch when matched by target_code != id', async () => {
  const db = createMockDb((sql, params) => {
    if (sql.includes('FROM entries')) {
      return [{ id: 85442, target_code: 90001, written_form: '밀착시키다', semantic_category: null, subject_category: null }];
    }
    if (params[0] !== 85442) return [];
    if (sql.includes('FROM senses')) return [{ id: 10, entry_id: 85442, sense_number: '1', definition: 'def' }];
    return [];
  });

  const detail = await entryDetail(db, 90001);
  assert.equal(db.batchCalls, 2);
  assert.ok(detail);
  assert.equal(detail.id, 85442);
  assert.equal(detail.senses.length, 1);
});
