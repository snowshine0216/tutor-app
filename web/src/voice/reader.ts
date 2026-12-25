// Who speaks a line: Doubao read-aloud (streamed WAV or cached blob) or the browser voice.
// The latest line always wins; failures before any audio fall back to the browser voice (with a 5 s watchdog).
import { pumpReadStream } from './stream-read';

export type Lang = 'zh' | 'en';
export type ReadAloud = 'doubao' | 'browser';
type ReadOutcome = 'completed' | 'cancelled' | 'error';
export type Playing = { stop: () => void };

export type ReadResponse =
  | { kind: 'blob'; blob: Blob }
  | { kind: 'stream'; read: () => Promise<{ done: true } | { done: false; value: Uint8Array }>; cancel: () => void };

export type StreamPlayer = {
  isAudioRunning: () => boolean;
  play: (pcm: ArrayBuffer) => void;
  finish: () => void;
  stop: () => void;
  remainingSeconds?: () => number;
};

export type ReaderDeps = {
  fetchStream: (text: string, signal?: AbortSignal) => Promise<ReadResponse>;
  createStreamPlayer: (sampleRate: number, onDrain: () => void, onError: () => void) => StreamPlayer;
  prepareAudio: () => void;
  audioSession: { enter: () => void; restore: () => void };
  play: (audio: Blob, onEnd: () => void, onError?: () => void) => Playing;
  browser: (text: string, lang: Lang, onStart: () => void, onEnd: () => void, onError?: () => void) => Playing;
  onNoSound?: (lang: Lang) => void;
};

export type ReadState = 'loading' | 'playing' | 'idle';

const FIRST_AUDIO_MS = 20_000;
const IDLE_AUDIO_MS = 12_000;
const BROWSER_START_MS = 5_000;
const ignore = () => undefined;

const makeTimers = () => {
  let first: ReturnType<typeof setTimeout> | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let browser: ReturnType<typeof setTimeout> | undefined;
  let drain: ReturnType<typeof setTimeout> | undefined;
  const clear = () => { clearTimeout(first); clearTimeout(idle); clearTimeout(browser); clearTimeout(drain); first = idle = browser = drain = undefined; };
  return {
    armFirst: (fn: () => void) => { clearTimeout(first); first = setTimeout(fn, FIRST_AUDIO_MS); },
    resetIdle: (fn: () => void) => { clearTimeout(first); clearTimeout(idle); idle = setTimeout(fn, IDLE_AUDIO_MS); },
    armBrowser: (fn: () => void) => { clearTimeout(browser); browser = setTimeout(fn, BROWSER_START_MS); },
    armDrain: (ms: number, fn: () => void) => { clearTimeout(drain); drain = setTimeout(fn, ms); },
    clearBrowser: () => { clearTimeout(browser); browser = undefined; },
    clear,
  };
};

type CallCtx = {
  d: ReaderDeps; text: string; lang: Lang; timers: ReturnType<typeof makeTimers>;
  isCurrent: () => boolean; start: () => void; end: (o: ReadOutcome) => void;
  setPlaying: (p: Playing) => void; stopCurrent: () => void; onNoSound?: () => void;
};

const notifyNoSound = (c: CallCtx) => { c.d.onNoSound?.(c.lang); c.onNoSound?.(); };

const runBrowser = (c: CallCtx) => {
  let settled = false;
  let started = false;
  const onStart = () => { if (c.isCurrent() && !settled) { started = true; c.timers.clearBrowser(); c.start(); } };
  const onEnd = () => { if (!settled) { settled = true; c.timers.clearBrowser(); c.end('completed'); } };
  const onError = () => {
    if (settled) return;
    settled = true; c.timers.clearBrowser();
    if (c.isCurrent() && !started) notifyNoSound(c);
    c.end('error');
  };
  const handle = c.d.browser(c.text, c.lang, onStart, onEnd, onError);
  if (settled) return;
  c.setPlaying({ stop: () => { c.timers.clearBrowser(); handle.stop(); } });
  c.timers.armBrowser(() => {
    if (!c.isCurrent() || settled || started) return;
    settled = true; handle.stop(); notifyNoSound(c); c.end('error');
  });
};

const onStreamResponse = (res: ReadResponse, c: CallCtx, controller: AbortController | null, markAudio: () => void) => {
  if (!c.isCurrent() || controller?.signal.aborted) { if (res.kind === 'stream') res.cancel(); return; }
  const noSound = () => { if (c.isCurrent()) notifyNoSound(c); };
  if (res.kind === 'blob') {
    c.timers.clear(); c.start();
    c.setPlaying(c.d.play(res.blob, () => c.end('completed'), () => { noSound(); c.end('error'); }));
    return;
  }
  const onIdle = () => { if (!c.isCurrent()) return; controller?.abort(); c.stopCurrent(); c.end('error'); };
  pumpReadStream(res, c.d, {
    isCurrent: () => c.isCurrent() && !controller?.signal.aborted,
    onAudio: () => { markAudio(); c.timers.resetIdle(onIdle); },
    clearTimers: () => c.timers.clear(),
    armDrain: (ms, fn) => c.timers.armDrain(ms, fn),
    start: c.start, end: (o) => c.end(o), noSound, fallback: () => runBrowser(c), setPlaying: c.setPlaying,
  });
};

const runFetchStream = (c: CallCtx, controller: AbortController | null) => {
  c.d.prepareAudio();
  let sawAudio = false;
  c.timers.armFirst(() => { if (c.isCurrent()) { controller?.abort(); runBrowser(c); } });
  c.d.fetchStream(c.text, controller?.signal)
    .then((res) => onStreamResponse(res, c, controller, () => { sawAudio = true; }))
    .catch(() => {
      if (!c.isCurrent() || controller?.signal.aborted) return;
      c.timers.clear();
      if (!sawAudio) runBrowser(c);
      else c.end('error');
    });
};

export const makeReader = (d: ReaderDeps) => {
  let seq = 0; let playing: Playing | null = null;
  let activeController: AbortController | null = null;
  let activeTimers: ReturnType<typeof makeTimers> | null = null;
  let endCurrent: (outcome: ReadOutcome) => void = ignore;

  const stopNow = () => {
    const controller = activeController; activeController = null; controller?.abort();
    activeTimers?.clear(); activeTimers = null;
    const p = playing; playing = null;
    const finish = endCurrent; endCurrent = ignore;
    if (p) d.audioSession.restore();
    finish('cancelled');
    p?.stop();
  };

  return (
    text: string, lang: Lang, mode: ReadAloud,
    onStart: () => void, onEnd: () => void,
    onState: (s: ReadState) => void = ignore,
    onOutcome: (o: ReadOutcome) => void = ignore,
    onNoSound?: () => void,
  ): void => {
    const mine = ++seq;
    stopNow();
    if (!text) return;
    let done = false;
    const timers = makeTimers();
    activeTimers = timers;
    const end = (outcome: ReadOutcome) => {
      if (done) return;
      done = true; timers.clear();
      if (endCurrent === end) endCurrent = ignore;
      if (mine === seq) { playing = null; activeController = null; activeTimers = null; }
      onState('idle'); onEnd(); onOutcome(outcome);
    };
    const c: CallCtx = {
      d, text, lang, timers, isCurrent: () => mine === seq,
      start: () => { onState('playing'); onStart(); }, end, setPlaying: (p) => { playing = p; },
      stopCurrent: () => { const p = playing; playing = null; p?.stop(); }, onNoSound,
    };
    endCurrent = end;
    onState('loading');
    if (mode === 'browser') { runBrowser(c); return; }
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    activeController = controller;
    runFetchStream(c, controller);
  };
};
