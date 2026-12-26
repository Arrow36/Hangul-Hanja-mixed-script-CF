import type { Candidate } from './types';

export interface OriginRow { entry_id: number; origin_raw: string | null }

type CandidateTuple = [number, string | null, string | null, string | null, number, string | null, string | null, number | null];
interface StaticCandidatesPayload {
  version: string;
  words: Record<string, CandidateTuple[]>;
}

const memory = new Map<string, Candidate[]>();
const originsMemory = new Map<string, OriginRow[]>();

const DB_NAME = 'hanja-dict-cache-v1';
const DB_VERSION = 1;
const STORE_CANDIDATES = 'candidates';
const STORE_ORIGINS = 'origins';
const STORE_META = 'meta';
const CANDIDATES_CACHE = 'hanja-candidates-v1';
const BATCH_SIZE = 80;
const CONCURRENCY = 4;

let dbPromise: Promise<IDBDatabase | null> | undefined;
let versionSyncPromise: Promise<void> = Promise.resolve();
let knownServerVersion: string | null = null;
let staticWords: Record<string, CandidateTuple[]> | null = null;
let staticWordsVersion: string | null = null;
let candidatesPromise: Promise<boolean> | undefined;

async function decompressGzipJson<T>(response: Response): Promise<T | null> {
  if (typeof DecompressionStream === 'undefined' || !response.body) return null;
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  const text = await new Response(stream).text();
  return JSON.parse(text) as T;
}

async function loadStaticCandidates(versionHint?: string | null): Promise<boolean> {
  if (typeof fetch === 'undefined' || typeof DecompressionStream === 'undefined') return false;
  const url = versionHint ? `/static/candidates.json.gz?v=${encodeURIComponent(versionHint)}` : '/static/candidates.json.gz';
  try {
    let cache: Cache | null = null;
    if (typeof caches !== 'undefined') {
      try {
        cache = await caches.open(CANDIDATES_CACHE);
        const hit = await cache.match(url);
        if (hit) {
          const parsed = await decompressGzipJson<StaticCandidatesPayload>(hit);
          if (parsed && parsed.words && typeof parsed.words === 'object') {
            staticWords = parsed.words;
            staticWordsVersion = parsed.version || null;
            return true;
          }
        }
      } catch {
        cache = null;
      }
    }

    const resp = await fetch(url);
    if (!resp.ok) return false;
    const clone = cache ? resp.clone() : null;
    const parsed = await decompressGzipJson<StaticCandidatesPayload>(resp);
    if (!parsed || !parsed.words || typeof parsed.words !== 'object') return false;
    staticWords = parsed.words;
    staticWordsVersion = parsed.version || null;
    if (cache && clone) {
      void cache.put(url, clone).catch(() => undefined);
    }
    return true;
  } catch {
    return false;
  }
}

export function preloadCandidates(): Promise<boolean> {
  return candidatesPromise ??= loadStaticCandidates();
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return dbPromise ??= new Promise(resolve => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_CANDIDATES)) db.createObjectStore(STORE_CANDIDATES);
        if (!db.objectStoreNames.contains(STORE_ORIGINS)) db.createObjectStore(STORE_ORIGINS);
        if (!db.objectStoreNames.contains(STORE_META)) db.createObjectStore(STORE_META);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function setDictionaryVersion(version: string | null): Promise<void> {
  if (!version) return Promise.resolve();
  knownServerVersion = version;
  if (staticWords && staticWordsVersion && staticWordsVersion !== version) {
    candidatesPromise = loadStaticCandidates(version);
  }
  versionSyncPromise = versionSyncPromise.then(async () => {
    const db = await openDb();
    if (!db) return;
    try {
      const current = await new Promise<string | undefined>(resolve => {
        const tx = db.transaction(STORE_META, 'readonly');
        const req = tx.objectStore(STORE_META).get('data_version');
        req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : undefined);
        req.onerror = () => resolve(undefined);
      });
      if (current === version) return;
      memory.clear();
      originsMemory.clear();
      await new Promise<void>(resolve => {
        const tx = db.transaction([STORE_CANDIDATES, STORE_ORIGINS, STORE_META], 'readwrite');
        tx.objectStore(STORE_CANDIDATES).clear();
        tx.objectStore(STORE_ORIGINS).clear();
        tx.objectStore(STORE_META).put(version, 'data_version');
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // Ignore IndexedDB quota/privacy errors.
    }
  });
  return versionSyncPromise;
}

async function idbGetMany<T>(storeName: string, keys: string[]): Promise<Map<string, T>> {
  const result = new Map<string, T>();
  if (!keys.length) return result;
  await versionSyncPromise;
  const db = await openDb();
  if (!db) return result;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      for (const key of keys) {
        const req = store.get(key);
        req.onsuccess = () => {
          if (req.result !== undefined) result.set(key, req.result as T);
        };
      }
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => resolve(result);
    } catch {
      resolve(result);
    }
  });
}

async function idbPutMany<T>(storeName: string, entries: Array<[string, T]>): Promise<void> {
  if (!entries.length) return;
  await versionSyncPromise;
  const db = await openDb();
  if (!db) return;
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const [key, value] of entries) store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function fetchBatched<T>(
  endpoint: string,
  words: string[],
  memCache: Map<string, T[]>,
  storeName: string
): Promise<Record<string, T[]>> {
  const unique = [...new Set(words.filter(w => w.length > 0 && w.length <= 100))];
  const out: Record<string, T[]> = {};
  const memMissing: string[] = [];

  for (const word of unique) {
    const cached = memCache.get(word);
    if (cached) out[word] = cached;
    else memMissing.push(word);
  }

  if (!memMissing.length) return out;

  const idbHits = await idbGetMany<T[]>(storeName, memMissing);
  const netMissing: string[] = [];
  for (const word of memMissing) {
    const hit = idbHits.get(word);
    if (hit) {
      memCache.set(word, hit);
      out[word] = hit;
    } else {
      netMissing.push(word);
    }
  }

  if (!netMissing.length) return out;

  const batches: string[][] = [];
  for (let i = 0; i < netMissing.length; i += BATCH_SIZE) {
    batches.push(netMissing.slice(i, i + BATCH_SIZE));
  }

  let cursor = 0;
  const toPersist: Array<[string, T[]]> = [];

  async function worker(): Promise<void> {
    while (cursor < batches.length) {
      const batch = batches[cursor++];
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ words: batch }),
      });
      if (!response.ok) throw new Error('词典服务暂时不可用，请稍后重试。');
      const results = await response.json() as Record<string, T[]>;
      for (const word of batch) {
        const list = results[word] ?? [];
        out[word] = list;
        memCache.set(word, list);
        toPersist.push([word, list]);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, batches.length) }, () => worker()));
  void idbPutMany(storeName, toPersist);
  return out;
}

export async function lookup(words: string[]): Promise<Record<string, Candidate[]>> {
  if (candidatesPromise) await candidatesPromise;
  if (staticWords && (!knownServerVersion || knownServerVersion === staticWordsVersion)) {
    const unique = [...new Set(words.filter(w => w.length > 0 && w.length <= 100))];
    const out: Record<string, Candidate[]> = {};
    for (const word of unique) {
      const tuples = staticWords[word];
      out[word] = tuples ? tuples.map(t => ({
        entry_id: t[0],
        written_form: word,
        origin_raw: t[1],
        replacement: t[2],
        replacement_type: t[3],
        is_reliable: t[4],
        part_of_speech: t[5],
        vocabulary_level: t[6],
        homonym_number: t[7],
      })) : [];
    }
    return out;
  }
  return fetchBatched<Candidate>('/api/dictionary/batch', words, memory, STORE_CANDIDATES);
}

export function lookupOrigins(words: string[]): Promise<Record<string, OriginRow[]>> {
  return fetchBatched<OriginRow>('/api/dictionary/origins', words, originsMemory, STORE_ORIGINS);
}
