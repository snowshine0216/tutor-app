// Browser audio edges for the reader: one shared <audio> element (unlocked on the first tap),
// one shared AudioContext for streaming PCM via the talk page's player, and the browser speech fallback.
import { spokenBlanks } from '@tutor/shared';
import { ApiError } from '../api';
import { makePlayer } from '../audio/player';
import { createAudioLifecycle } from './audio-context';
import { makeReader, type Lang, type ReadResponse, type StreamPlayer } from './reader';

const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA=';
const audioEl = typeof Audio !== 'undefined' ? new Audio() : null;
let savedSession: string | null = null;

const audioLife = createAudioLifecycle({
  create: () => (typeof AudioContext === 'undefined' ? null : new AudioContext()),
});

const unlockOnce = () => {
  if (!audioEl || typeof document === 'undefined') return;
  const unlock = () => { audioEl.src = SILENT_WAV; void audioEl.play().catch(() => undefined); };
  document.addEventListener('pointerdown', unlock, { once: true, capture: true });
  audioLife.bindPointerDown(document);
};
unlockOnce();

const speakStream = async (text: string, signal?: AbortSignal): Promise<ReadResponse> => {
  const res = await fetch('/api/speak', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal });
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => ({})));
  if (res.headers.get('x-cache') === 'hit' || !res.body) return { kind: 'blob', blob: await res.blob() };
  const reader = res.body.getReader();
  return { kind: 'stream', read: () => reader.read(), cancel: () => { void reader.cancel().catch(() => undefined); } };
};

const audioSession = {
  enter: () => {
    try {
      const s = (navigator as unknown as { audioSession?: { type?: string } }).audioSession;
      if (!s || typeof s !== 'object' || s.type === 'play-and-record') return;
      if (savedSession === null) savedSession = s.type ?? 'auto';
      s.type = 'playback';
    } catch { /* unsupported browser */ }
  },
  restore: () => {
    try {
      if (savedSession === null) return;
      const s = (navigator as unknown as { audioSession?: { type?: string } }).audioSession;
      if (s && typeof s === 'object') s.type = savedSession;
      savedSession = null;
    } catch { /* unsupported browser */ }
  },
};

const createStreamPlayer = (_rate: number, onDrain: () => void): StreamPlayer => {
  const ctx = audioLife.ensure();
  let finished = false;
  let player: ReturnType<typeof makePlayer> | null = null;
  const checkDrain = () => { if (finished && !player?.playing()) onDrain(); };
  return {
    isAudioRunning: () => ctx?.state === 'running',
    play: (pcm) => {
      if (!ctx) return;
      player ??= makePlayer(ctx, (on) => { if (!on) checkDrain(); });
      player.play(pcm);
    },
    finish: () => { finished = true; checkDrain(); },
    stop: () => { finished = false; player?.flush(); },
    remainingSeconds: () => player?.remaining() ?? 0,
  };
};

// Revoke a clip's URL only once the element moves to the next clip (avoids ERR_FILE_NOT_FOUND on stopped loads).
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
  return { stop: () => { audioEl.pause(); audioEl.onended = null; audioEl.onerror = null; } };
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

export const prepareAudioContext = (): AudioContext | null => {
  audioLife.prepare();
  return audioLife.ensure();
};

export const readAloud = makeReader({
  fetchStream: speakStream,
  createStreamPlayer,
  prepareAudio: audioLife.prepare,
  audioSession,
  play: playBlob,
  browser: browserVoice,
});
