export interface KiwiToken { form: string; tag: string; start: number; len: number }
export interface KiwiProgress {
  loadedBytes: number;
  totalBytes: number;
  phase: 'downloading' | 'initializing';
}
export interface KiwiFailure {
  code: 'wasm' | 'manifest' | 'manifest-format' | 'download' | 'size' | 'build' | 'worker' | 'unknown';
  detail?: string;
  file?: string;
  status?: number;
  expected?: number;
  actual?: number;
}
export class KiwiLoadError extends Error {
  constructor(readonly failure: KiwiFailure) {
    super(`${failure.code}: ${failure.file ?? failure.detail ?? ''}`);
  }
}
type Reply =
  | { id: number; ok: boolean; tokens?: KiwiToken[]; error?: KiwiFailure }
  | { type: 'progress'; progress: KiwiProgress };

const worker = new Worker('/static/kiwi-worker.js', { type: 'module' });
let nextId = 0;
const pending = new Map<number, { resolve: (v: { id: number; ok: boolean; tokens?: KiwiToken[]; error?: KiwiFailure }) => void; reject: (e: Error) => void }>();
const progressListeners = new Set<(progress: KiwiProgress) => void>();

worker.onmessage = (event: MessageEvent<Reply>) => {
  const data = event.data;
  if ('type' in data && data.type === 'progress') {
    for (const listener of progressListeners) listener(data.progress);
    return;
  }
  const reply = data as { id: number; ok: boolean; tokens?: KiwiToken[]; error?: KiwiFailure };
  const entry = pending.get(reply.id);
  if (!entry) return;
  pending.delete(reply.id);
  reply.ok ? entry.resolve(reply) : entry.reject(new KiwiLoadError(reply.error ?? {code:'unknown'}));
};
worker.onerror = (event) => {
  for (const entry of pending.values()) entry.reject(new KiwiLoadError({code:'worker',detail:event.message}));
  pending.clear();
};
worker.onmessageerror = () => {
  for (const entry of pending.values()) entry.reject(new KiwiLoadError({code:'worker'}));
  pending.clear();
};
function send(type: 'init' | 'tokenize', text = '', reportProgress = false): Promise<{ id: number; ok: boolean; tokens?: KiwiToken[]; error?: KiwiFailure }> {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage(type === 'init' ? { id, type, reportProgress } : { id, type, text });
  });
}
let ready: Promise<void> | undefined;
export function initializeKiwi(onProgress?: (progress: KiwiProgress) => void): Promise<void> {
  if (onProgress) progressListeners.add(onProgress);
  return ready ??= send('init', '', true).then(() => undefined).finally(() => {
    progressListeners.clear();
  });
}
export async function tokenize(text: string): Promise<KiwiToken[]> {
  await initializeKiwi();
  return (await send('tokenize', text)).tokens ?? [];
}
