// Browser audio edges for the reader: one shared <audio> element (unlocked on the first tap, which iPad Safari
// requires before audio can start after a network wait) and the browser's speech voice as the fallback.
import { spokenBlanks } from '@tutor/shared';
import { speakAudio } from '../api';
import { makeReader, type Lang } from './reader';

const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA=';

const audioEl = typeof Audio !== 'undefined' ? new Audio() : null;

const unlockOnce = () => {
  if (!audioEl || typeof document === 'undefined') return;
  const unlock = () => { audioEl.src = SILENT_WAV; void audioEl.play().catch(() => undefined); };
  document.addEventListener('pointerdown', unlock, { once: true, capture: true });
};
unlockOnce();

// A stopped clip may still be loading, and revoking its URL then logs net::ERR_FILE_NOT_FOUND (journey J2 caught it).
// So a clip's URL is revoked only once the element has moved on to the next clip: at most one URL stays alive.
const clip = { url: '' };

const playBlob = (blob: Blob, onEnd: () => void, onError?: () => void) => {
  if (!audioEl) { (onError ?? onEnd)(); return { stop: () => undefined }; }
  const url = URL.createObjectURL(blob);
  const finish = (cb: () => void) => { audioEl.onended = null; audioEl.onerror = null; cb(); };
  const done = () => finish(onEnd);
  const fail = () => finish(onError ?? onEnd);
  audioEl.onended = done; audioEl.onerror = fail;
  audioEl.src = url;
  if (clip.url) URL.revokeObjectURL(clip.url);
  clip.url = url;
  void audioEl.play().catch(fail);
  return { stop: () => { audioEl.pause(); done(); } };
};

const browserVoice = (text: string, lang: Lang, onStart: () => void, onEnd: () => void, onError?: () => void) => {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  if (!synth) { (onError ?? onEnd)(); return { stop: () => undefined }; }
  synth.cancel();
  const u = new SpeechSynthesisUtterance(spokenBlanks(text).slice(0, 1500));
  u.lang = lang === 'en' ? 'en-US' : 'zh-CN';
  u.rate = 0.9;
  u.onstart = onStart; u.onend = onEnd; u.onerror = onError ?? onEnd;
  synth.speak(u);
  return { stop: () => synth.cancel() };
};

export const readAloud = makeReader({ fetchAudio: speakAudio, play: playBlob, browser: browserVoice });
