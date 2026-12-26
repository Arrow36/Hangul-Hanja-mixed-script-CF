import { initializeKiwi, tokenize, KiwiLoadError } from './kiwi';
import type { KiwiFailure, KiwiProgress } from './kiwi';
import { convert, populateOrigins, prefetchCollocations } from './converter';
import { preloadCandidates, setDictionaryVersion } from './dictionary';
import { modelLoadingText, modelFailureText } from './model-status';
import type { Segment } from './types';

declare global {
  interface Window {
    cfConvert: (text: string, requestId: string) => Promise<{ request_id: string; segments: Segment[] }>;
    cfPopulateOrigins?: (segments: Segment[]) => Promise<boolean>;
    cfSetDictVersion?: (version: string | null) => Promise<void>;
  }
}
declare const LanguageRoutes: { initialLanguage: () => string };

const status = document.getElementById('kiwi-status');
let language = LanguageRoutes.initialLanguage();
let failure: KiwiFailure | undefined;
let progress: KiwiProgress | undefined;

const setStatus = (message: string) => {
  if (!status) return;
  status.textContent = message;
  status.hidden = !message;
};
const renderStatus = () => setStatus(failure ? modelFailureText(language, failure) : modelLoadingText(language, progress));
renderStatus();

document.getElementById('language-select')?.addEventListener('change', event => {
  language = (event.target as HTMLSelectElement).value;
  if (!status?.hidden) renderStatus();
});
window.addEventListener('popstate', () => {
  language = LanguageRoutes.initialLanguage();
  if (!status?.hidden) renderStatus();
});

void prefetchCollocations();
void preloadCandidates();

initializeKiwi(nextProgress => {
  progress = nextProgress;
  if (!failure && !status?.hidden) renderStatus();
}).then(() => {
  progress = undefined;
  setStatus('');
}).catch(error => {
  console.error('Kiwi initialization failed', error);
  failure = error instanceof KiwiLoadError ? error.failure : { code: 'unknown', detail: error instanceof Error ? error.message : String(error) };
  renderStatus();
});

window.cfPopulateOrigins = (segments) => populateOrigins(segments);
window.cfSetDictVersion = (version) => setDictionaryVersion(version);
window.cfConvert = async (text, requestId) => {
  await initializeKiwi();
  const tokens = await tokenize(text);
  return {
    request_id: requestId,
    segments: await convert(text, tokens, undefined, undefined, undefined, { skipOrigins: true }),
  };
};
