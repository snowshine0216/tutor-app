// Hook backing <PushToTalkButton /> (T176): mic capture, WAV encoding, POST /api/talk/transcribe, guaranteed cleanup.
import { useCallback, useEffect, useRef, useState } from 'react';
import { openMic, setAudioSession, type Mic } from '../audio/mic';
import { bytesToBase64, concatInt16, encodeWav16k, MIN_SAMPLES } from '../dictation/wav';
import { initialPttState, PTT_HINTS, PTT_MAX_MS, reducePtt, type PttEffect, type PttEvent, type PttState } from './ptt-state';

const TALK_MAX_SAMPLES = 60 * 16_000;

type TranscribeOutcome = { ok: true; text: string } | { ok: false; hint: string };

export const transcribeTalk = async (
  audio: string,
  ref: string | undefined,
  signal: AbortSignal,
  fetchFn: typeof fetch = fetch,
): Promise<TranscribeOutcome> => {
  const payload = ref ? { audio, ref } : { audio };
  try {
    const res = await fetchFn('/api/talk/transcribe', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal,
    });
    if (res.status === 422) return { ok: false, hint: PTT_HINTS.NOTHING_HEARD };
    if (!res.ok) return { ok: false, hint: PTT_HINTS.SEND_ERROR };
    const body = await res.json() as { text?: string };
    const text = body.text?.trim() ?? '';
    return text ? { ok: true, text } : { ok: false, hint: PTT_HINTS.NOTHING_HEARD };
  } catch (err) {
    if (signal.aborted) throw err;
    return { ok: false, hint: PTT_HINTS.SEND_ERROR };
  }
};

type CaptureSession = {
  frames: Int16Array[];
  samples: number;
  mic?: Mic;
  ctx?: AudioContext;
  openAbort: AbortController;
  timer?: ReturnType<typeof setTimeout>;
  closed: boolean;
};

export const closeSession = (cap: CaptureSession | null) => {
  if (!cap || cap.closed) return;
  cap.closed = true;
  if (cap.timer !== undefined) clearTimeout(cap.timer);
  cap.openAbort.abort();
  cap.mic?.stop();
  setAudioSession('playback');
  void cap.ctx?.close().catch(() => undefined);
};

const makeContext = (): AudioContext | undefined => {
  try { return new AudioContext(); } catch { return undefined; }
};

export type PushToTalkOptions = {
  refId?: string;
  disabled?: boolean;
  onStart?: () => void;
  onText: (text: string) => void;
  onStatus?: (msg: string) => void;
  onBusyChange?: (busy: boolean) => void;
};

const wireOpenMic = (ctx: AudioContext, cap: CaptureSession, onReady: () => void, onFail: () => void, onAutoStop: () => void) => {
  const pushFrame = (frame: Int16Array) => {
    if (cap.closed || cap.samples >= TALK_MAX_SAMPLES) return;
    cap.frames.push(frame);
    cap.samples += frame.length;
  };
  void openMic(ctx, pushFrame, () => {}, cap.openAbort.signal).then((mic) => {
    if (cap.closed) { mic.stop(); return; }
    cap.mic = mic;
    cap.timer = setTimeout(onAutoStop, PTT_MAX_MS);
    onReady();
  }).catch(() => { if (!cap.closed) { closeSession(cap); onFail(); } });
};

const startCapture = (onReady: () => void, onFail: () => void, onAutoStop: () => void): CaptureSession | null => {
  const ctx = makeContext();
  if (!ctx) { onFail(); return null; }
  const cap: CaptureSession = { frames: [], samples: 0, ctx, openAbort: new AbortController(), closed: false };
  setAudioSession('play-and-record');
  void ctx.resume().catch(() => undefined);
  wireOpenMic(ctx, cap, onReady, onFail, onAutoStop);
  return cap;
};

type Refs = {
  state: React.MutableRefObject<PttState>;
  cap: React.MutableRefObject<CaptureSession | null>;
  req: React.MutableRefObject<AbortController | null>;
  opts: React.MutableRefObject<PushToTalkOptions>;
};

const encodeFrames = (frames: readonly Int16Array[]): string | null => {
  const pcm = concatInt16(frames, TALK_MAX_SAMPLES);
  if (pcm.length < MIN_SAMPLES) return null;
  return bytesToBase64(encodeWav16k(pcm));
};

const sendAudio = async (refs: Refs, frames: Int16Array[], dispatch: (ev: PttEvent) => void) => {
  const audio = encodeFrames(frames);
  if (!audio) {
    dispatch({ type: 'error', hint: PTT_HINTS.TOO_SHORT });
    return;
  }
  const ctrl = new AbortController();
  refs.req.current = ctrl;
  try {
    const out = await transcribeTalk(audio, refs.opts.current.refId, ctrl.signal);
    if (refs.req.current !== ctrl || ctrl.signal.aborted) return;
    refs.req.current = null;
    if (out.ok) { dispatch({ type: 'transcribed' }); refs.opts.current.onText(out.text); }
    else dispatch({ type: 'error', hint: out.hint });
  } catch { /* aborted */ }
};

const runEffect = (effect: PttEffect, refs: Refs, dispatch: (ev: PttEvent) => void, setHintState: (h: string) => void) => {
  if (effect === 'openMic') {
    refs.opts.current.onStart?.();
    refs.cap.current = startCapture(
      () => dispatch({ type: 'micReady', now: Date.now() }),
      () => dispatch({ type: 'micFailed', hint: PTT_HINTS.MIC_ERROR }),
      () => dispatch({ type: 'autoStop', now: Date.now() }),
    );
  } else if (effect === 'closeMic') {
    closeSession(refs.cap.current); refs.cap.current = null;
  } else if (effect === 'sendMic') {
    const frames = refs.cap.current?.frames ?? [];
    closeSession(refs.cap.current); refs.cap.current = null;
    void sendAudio(refs, frames, dispatch);
  } else if (effect === 'abortRequest') {
    refs.req.current?.abort(); refs.req.current = null;
    setHintState('');
  }
};

const usePttCleanup = (refs: Refs, dispatch: (ev: PttEvent) => void) => {
  useEffect(() => {
    const abort = () => dispatch({ type: 'abort' });
    window.addEventListener('blur', abort);
    return () => {
      window.removeEventListener('blur', abort);
      closeSession(refs.cap.current); refs.cap.current = null;
      refs.req.current?.abort(); refs.req.current = null;
      refs.opts.current.onBusyChange?.(false);
    };
  }, [dispatch]); // eslint-disable-line react-hooks/exhaustive-deps
};

export const usePushToTalk = (options: PushToTalkOptions) => {
  const [view, setView] = useState<PttState>(initialPttState);
  const refs: Refs = { state: useRef(view), cap: useRef<CaptureSession | null>(null), req: useRef<AbortController | null>(null), opts: useRef(options) };
  refs.opts.current = options;
  const dispatch = useCallback((ev: PttEvent) => {
    const { state, effect } = reducePtt(refs.state.current, ev);
    refs.state.current = state; setView(state);
    if (state.hint) refs.opts.current.onStatus?.(state.hint);
    runEffect(effect, refs, dispatch, (hint) => setView((v) => ({ ...v, hint })));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const busy = view.phase !== 'idle';
  useEffect(() => { refs.opts.current.onBusyChange?.(busy); }, [busy]); // eslint-disable-line react-hooks/exhaustive-deps
  usePttCleanup(refs, dispatch);
  return { view, dispatch };
};
