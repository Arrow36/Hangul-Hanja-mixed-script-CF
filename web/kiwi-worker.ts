import { KiwiBuilder, Match } from 'kiwi-nlp';
import type { Kiwi } from 'kiwi-nlp';
import type { KiwiFailure, KiwiProgress } from './kiwi';
import { MODEL_MANIFEST } from './generated/model-manifest';

type RequestMessage = { id: number; type: 'tokenize'; text: string } | { id: number; type: 'init'; reportProgress?: boolean };
let kiwiPromise: Promise<Kiwi> | undefined;
let emitProgress = false;

class ModelError extends Error {
  constructor(readonly failure: KiwiFailure) { super(failure.code); }
}

interface ChunkTask {
  fileName: string;
  partName: string;
  rawOffset: number;
  rawSize: number;
  compressedSize: number;
  index: number;
}

const CONCURRENCY = Math.min(6, Math.max(3, (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4));
const CACHE_NAME = `kiwi-model-raw-${MODEL_MANIFEST.version}`;

async function openModelCache(): Promise<Cache | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(CACHE_NAME);
    void caches.keys().then(keys =>
      Promise.all(keys.filter(k => k.startsWith('kiwi-model-') && k !== CACHE_NAME).map(k => caches.delete(k)))
    ).catch(() => undefined);
    return cache;
  } catch {
    return null;
  }
}

async function fetchPart(path: string, onChunkBytes: (loaded: number) => void, cacheMode?: RequestCache): Promise<Uint8Array> {
  try {
    const response = await fetch(path, cacheMode ? { cache: cacheMode } : undefined);
    if (!response.ok) throw new ModelError({ code: 'download', file: path, status: response.status });
    if (!response.body) {
      const buf = new Uint8Array(await response.arrayBuffer());
      onChunkBytes(buf.byteLength);
      return buf;
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.byteLength;
        onChunkBytes(total);
      }
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  } catch (cause) {
    if (cause instanceof ModelError) throw cause;
    throw new ModelError({ code: 'download', file: path, detail: message(cause) });
  }
}

async function decompressInto(compressed: Uint8Array, target: Uint8Array, rawOffset: number, expectedRawSize: number, partName: string): Promise<void> {
  if (typeof DecompressionStream === 'undefined') {
    throw new ModelError({ code: 'build', detail: 'DecompressionStream unavailable' });
  }
  const stream = new Blob([compressed as unknown as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.getReader();
  let written = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (written + value.byteLength > expectedRawSize) {
        throw new ModelError({ code: 'size', file: partName, expected: expectedRawSize, actual: written + value.byteLength });
      }
      target.set(value, rawOffset + written);
      written += value.byteLength;
    }
  } catch (cause) {
    if (cause instanceof ModelError) throw cause;
    throw new ModelError({ code: 'build', file: partName, detail: message(cause) });
  }
  if (written !== expectedRawSize) {
    throw new ModelError({ code: 'size', file: partName, expected: expectedRawSize, actual: written });
  }
}

async function loadModel(onProgress: (progress: KiwiProgress) => void): Promise<Kiwi> {
  const manifest = MODEL_MANIFEST;
  if (!manifest || !manifest.files || typeof manifest.files !== 'object') {
    throw new ModelError({ code: 'manifest-format' });
  }

  const wasmPromise = KiwiBuilder.create(`/static/kiwi-wasm.v${manifest.version}.wasm`).catch(cause => {
    throw new ModelError({ code: 'wasm', detail: message(cause) });
  });
  const cachePromise = openModelCache();

  const files: Record<string, Uint8Array> = {};
  const tasks: ChunkTask[] = [];
  for (const [fileName, entry] of Object.entries(manifest.files)) {
    const totalRaw = entry.rawSizes.reduce((sum, n) => sum + n, 0);
    files[fileName] = new Uint8Array(totalRaw);
    let rawOffset = 0;
    for (let i = 0; i < entry.parts.length; i++) {
      tasks.push({
        fileName,
        partName: entry.parts[i],
        rawOffset,
        rawSize: entry.rawSizes[i],
        compressedSize: entry.compressedSizes[i],
        index: tasks.length,
      });
      rawOffset += entry.rawSizes[i];
    }
  }

  const totalBytes = manifest.totalCompressedBytes;
  const perTaskBytes = new Float64Array(tasks.length);
  let loadedBytes = 0;
  let lastReport = 0;

  const report = (phase: KiwiProgress['phase'], force = false) => {
    const now = Date.now();
    if (!force && now - lastReport < 100) return;
    lastReport = now;
    onProgress({ loadedBytes: Math.min(loadedBytes, totalBytes), totalBytes, phase });
  };

  const setTaskLoaded = (index: number, bytes: number) => {
    const clamped = Math.min(bytes, tasks[index].compressedSize);
    loadedBytes += clamped - perTaskBytes[index];
    perTaskBytes[index] = clamped;
    report('downloading');
  };

  const cache = await cachePromise;
  let cursor = 0;

  async function workerLoop(): Promise<void> {
    while (cursor < tasks.length) {
      const task = tasks[cursor++];
      const path = `${manifest.baseUrl}${task.partName}`;
      const rawCacheKey = `${path}.raw`;
      let hitRaw = false;

      if (cache) {
        try {
          const cached = await cache.match(rawCacheKey);
          if (cached) {
            const rawBuf = new Uint8Array(await cached.arrayBuffer());
            if (rawBuf.byteLength === task.rawSize) {
              files[task.fileName].set(rawBuf, task.rawOffset);
              setTaskLoaded(task.index, task.compressedSize);
              hitRaw = true;
            } else {
              await cache.delete(rawCacheKey);
            }
          }
        } catch {
          // Ignore cache read failures and fall back to network.
        }
      }

      if (!hitRaw) {
        let compressed = await fetchPart(path, bytes => setTaskLoaded(task.index, bytes));
        if (compressed.byteLength !== task.compressedSize) {
          setTaskLoaded(task.index, 0);
          compressed = await fetchPart(path, bytes => setTaskLoaded(task.index, bytes), 'no-store');
        }
        if (compressed.byteLength !== task.compressedSize) {
          throw new ModelError({ code: 'size', file: task.partName, expected: task.compressedSize, actual: compressed.byteLength });
        }
        setTaskLoaded(task.index, task.compressedSize);
        await decompressInto(compressed, files[task.fileName], task.rawOffset, task.rawSize, task.partName);
        if (cache) {
          const rawCopy = files[task.fileName].slice(task.rawOffset, task.rawOffset + task.rawSize);
          void cache.put(rawCacheKey, new Response(rawCopy as unknown as BodyInit, {
            headers: { 'content-type': 'application/octet-stream' },
          })).catch(() => undefined);
        }
      }
    }
  }

  report('downloading', true);
  const [builder] = await Promise.all([
    wasmPromise,
    Promise.all(Array.from({ length: Math.min(CONCURRENCY, tasks.length) }, () => workerLoop())),
  ]);
  report('downloading', true);
  onProgress({ loadedBytes: totalBytes, totalBytes, phase: 'initializing' });

  try {
    const kiwi = await builder.build({
      modelFiles: files,
      modelType: 'cong',
      loadMultiDict: false,
      loadTypoDict: false,
    });
    for (const key of Object.keys(files)) delete files[key];
    return kiwi;
  } catch (cause) {
    throw new ModelError({ code: 'build', detail: message(cause) });
  }
}

function message(error: unknown): string { return error instanceof Error ? error.message : String(error); }

self.onmessage = async (event: MessageEvent<RequestMessage>) => {
  const { id, type } = event.data;
  if (type === 'init' && event.data.reportProgress) emitProgress = true;
  try {
    kiwiPromise ??= loadModel(progress => {
      if (emitProgress) self.postMessage({ type: 'progress', progress });
    });
    const kiwi = await kiwiPromise;
    if (type === 'init') {
      self.postMessage({ id, ok: true, version: MODEL_MANIFEST.version });
    } else {
      const result = kiwi.analyze(event.data.text, Match.allWithNormalizing);
      self.postMessage({ id, ok: true, tokens: result.tokens.map(t => ({ form: t.str, tag: t.tag, start: t.position, len: t.length })) });
    }
  } catch (error) {
    console.error('Kiwi initialization failed', error);
    self.postMessage({ id, ok: false, error: error instanceof ModelError ? error.failure : { code: 'unknown', detail: message(error) } });
  }
};
