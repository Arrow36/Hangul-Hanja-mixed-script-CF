export interface Candidate {
  entry_id: number; written_form: string; origin_raw: string | null; replacement: string | null;
  replacement_type: string | null; is_reliable: number; part_of_speech: string | null;
  vocabulary_level: string | null; homonym_number: number | null;
}
type Row = Record<string, unknown>;
interface Compatibility {
  semantic_categories?: string[];
  subject_categories?: string[];
  syntactic_patterns?: Record<string, string[]>;
  word_forms?: Row[];
  references?: Record<string, number | null>;
}

const UI_DICT_LANGUAGE: Record<string, string> = {
  zh: '중국어', en: '영어', ja: '일본어', fr: '프랑스어', es: '스페인어',
  ru: '러시아어', vi: '베트남어', mn: '몽골어', ar: '아랍어', th: '타이어', id: '인도네시아어',
};

export async function batchCandidates(db: D1Database, words: string[]): Promise<Record<string, Candidate[]>> {
  const result: Record<string, Candidate[]> = Object.fromEntries(words.map(w => [w, []]));
  if (!words.length) return result;
  const placeholders = words.map(() => '?').join(',');
  const query = `SELECT cc.entry_id, cc.written_form, cc.origin_raw, cc.replacement, cc.replacement_type, cc.is_reliable,
    e.part_of_speech, e.vocabulary_level, e.homonym_number FROM conversion_candidates cc
    JOIN entries e ON e.id = cc.entry_id WHERE cc.written_form IN (${placeholders})
    ORDER BY cc.written_form, cc.is_reliable DESC, e.homonym_number ASC`;
  const rows = await db.prepare(query).bind(...words).all<Candidate>();
  for (const row of rows.results) result[row.written_form]?.push(row);
  return result;
}

export async function batchOrigins(db: D1Database, words: string[]): Promise<Record<string, Row[]>> {
  const result: Record<string, Row[]> = Object.fromEntries(words.map(w => [w, []]));
  if (!words.length) return result;
  const rows = await db.prepare(`SELECT id AS entry_id, written_form, origin_raw FROM entries WHERE written_form IN (${words.map(() => '?').join(',')}) ORDER BY id`).bind(...words).all<Row>();
  for (const row of rows.results) result[String(row.written_form)]?.push(row);
  return result;
}

export async function search(db: D1Database, query: string, type: string, page: number, size: number, uiLang?: string) {
  let where: string;
  let params: (string | number)[];
  if (type === 'entry_id') {
    where = '(id=? OR target_code=?)';
    params = [Number(query), Number(query)];
  } else {
    const field = type === 'origin' ? 'origin_raw' : 'written_form';
    const codepoints = Array.from(query);
    const last = codepoints.pop()!;
    const upper = codepoints.join('') + String.fromCodePoint(last.codePointAt(0)! + 1);
    where = `${field} >= ? AND ${field} < ?`;
    params = [query, upper];
  }
  const dictLang = uiLang ? UI_DICT_LANGUAGE[uiLang] : undefined;
  const translatedCols = dictLang
    ? `, (SELECT eq.lemma FROM equivalents eq JOIN senses s ON s.id=eq.sense_id WHERE s.entry_id=entries.id AND eq.language=? ORDER BY s.sense_number, eq.id LIMIT 1) AS translated_lemma,
       (SELECT eq.definition FROM equivalents eq JOIN senses s ON s.id=eq.sense_id WHERE s.entry_id=entries.id AND eq.language=? ORDER BY s.sense_number, eq.id LIMIT 1) AS translated_preview`
    : '';
  const listParams = dictLang ? [dictLang, dictLang, ...params, size, (page - 1) * size] : [...params, size, (page - 1) * size];
  const [countRes, listRes] = await db.batch([
    db.prepare(`SELECT count(*) AS n FROM entries WHERE ${where}`).bind(...params),
    db.prepare(`SELECT id,target_code,written_form,homonym_number,part_of_speech,origin_raw,vocabulary_level,
      (SELECT definition FROM senses WHERE entry_id=entries.id ORDER BY sense_number LIMIT 1) AS definition_preview${translatedCols}
      FROM entries WHERE ${where} ORDER BY written_form,homonym_number LIMIT ? OFFSET ?`).bind(...listParams),
  ]);
  const total = (countRes.results[0] as { n?: number } | undefined)?.n ?? 0;
  return { query, total, page, page_size: size, results: listRes.results as Row[] };
}

function groupByKey(rows: Row[], key: string): Map<number, Row[]> {
  const map = new Map<number, Row[]>();
  for (const row of rows) {
    const k = Number(row[key]);
    const list = map.get(k);
    if (list) list.push(row);
    else map.set(k, [row]);
  }
  return map;
}

function detailStatements(db: D1Database, entryId: number): D1PreparedStatement[] {
  return [
    db.prepare('SELECT data_json FROM entry_compatibility WHERE entry_id=?').bind(entryId),
    db.prepare('SELECT * FROM senses WHERE entry_id=? ORDER BY sense_number').bind(entryId),
    db.prepare('SELECT * FROM equivalents WHERE sense_id IN (SELECT id FROM senses WHERE entry_id=?) ORDER BY id').bind(entryId),
    db.prepare('SELECT * FROM sense_examples WHERE sense_id IN (SELECT id FROM senses WHERE entry_id=?) ORDER BY id').bind(entryId),
    db.prepare('SELECT * FROM sense_relations WHERE sense_id IN (SELECT id FROM senses WHERE entry_id=?) ORDER BY id').bind(entryId),
    db.prepare('SELECT * FROM word_forms WHERE entry_id=? ORDER BY id').bind(entryId),
    db.prepare('SELECT * FROM form_representations WHERE word_form_id IN (SELECT id FROM word_forms WHERE entry_id=?) ORDER BY id').bind(entryId),
    db.prepare('SELECT * FROM related_forms WHERE entry_id=? ORDER BY id').bind(entryId),
  ];
}

export async function entryDetail(db: D1Database, id: number): Promise<Row | null> {
  const entryStmt = db.prepare(`SELECT id,target_code,written_form,variant,homonym_number,lexical_unit,part_of_speech,
    origin_raw,vocabulary_level,annotation,semantic_category,subject_category FROM entries
    WHERE id=? OR target_code=? ORDER BY CASE WHEN id=? THEN 0 ELSE 1 END,id LIMIT 1`).bind(id, id, id);
  const firstBatch = await db.batch([entryStmt, ...detailStatements(db, id)]);
  const entry = (firstBatch[0].results[0] as Row | undefined) ?? null;
  if (!entry) return null;

  const actual = Number(entry.id);
  const childResults = actual === id
    ? firstBatch.slice(1)
    : await db.batch(detailStatements(db, actual));

  const extra = (childResults[0].results[0] as { data_json?: string } | undefined);
  const compatibility: Compatibility = extra?.data_json ? JSON.parse(extra.data_json) as Compatibility : {};
  entry.semantic_categories = compatibility.semantic_categories ?? (entry.semantic_category ? [entry.semantic_category] : []);
  entry.subject_categories = compatibility.subject_categories ?? (entry.subject_category ? [entry.subject_category] : []);
  entry.references = compatibility.references ?? {};

  const senses = childResults[1].results as Row[];
  const equiv = groupByKey(childResults[2].results as Row[], 'sense_id');
  const examples = groupByKey(childResults[3].results as Row[], 'sense_id');
  const relations = groupByKey(childResults[4].results as Row[], 'sense_id');

  entry.senses = senses.map(s => ({
    ...s,
    syntactic_patterns: compatibility.syntactic_patterns?.[String(s.sense_number)] ?? (s.syntactic_pattern ? [s.syntactic_pattern] : []),
    equivalents: equiv.get(Number(s.id)) ?? [],
    examples: examples.get(Number(s.id)) ?? [],
    relations: relations.get(Number(s.id)) ?? [],
    multimedia: [],
  }));

  const wordForms = childResults[5].results as Row[];
  const representations = groupByKey(childResults[6].results as Row[], 'word_form_id');
  entry.word_forms = compatibility.word_forms ?? wordForms.map(w => ({ ...w, sub_forms: representations.get(Number(w.id)) ?? [] }));
  entry.related_forms = childResults[7].results as Row[];
  entry.raw_json = null;
  return entry;
}

export async function rawEntry(db: D1Database, id: number): Promise<unknown | null> {
  const rows = (await db.prepare('SELECT content FROM entry_raw_chunks WHERE entry_id=? ORDER BY chunk_index').bind(id).all<{ content: string }>()).results;
  return rows.length ? JSON.parse(rows.map(r => r.content).join('')) as unknown : null;
}
