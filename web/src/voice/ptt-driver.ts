// Imperative push-to-talk driver backing usePushToTalk (T176, T189). Pure Node-testable with zero React dependency.
import { bytesToBase64, concatInt16, encodeWav16k, MIN_SAMPLES } from '../dictation/wav';
import { initialPttState, PTT_HINTS, PTT_MAX_MS, PTT_MIN_MS, reducePtt, type PttEffect, type PttEvent, type PttState } from './ptt-state';
import { classifyEmptyHold, reportMicFailure } from './ptt-report';
import { openTalkMic, type TalkMic, type TalkMicStatus } from './talk-mic';
import { transcribeTalk, type PushToTalkOptions } from './usePushToTalk';

const TALK_MAX_SAMPLES = 60 * 16_000;

type PttDriverSink = {
  setView: (next: PttState | ((prev: PttState) => PttState)) => void;
  setLevel: (v: number) => void;
  setElapsed: (v: number) => void;
};

type PttDriverDeps = {
  fetchFn?: typeof fetch;
  openMicFn?: () => TalkMic;
  reportFn?: typeof reportMicFailure;
};

type Hold = {
  timer?: ReturnType<typeof setTimeout>;
  tick?: ReturnType<typeof setInterval>;
  offStatus?: () => void;
  offLevel?: () => void;
  openedDuringHold: boolean;
  pressedAt: number;
  openingMisses: number;
};

type Ctx = {
  state: PttState;
  mic: TalkMic | null;
  ownsMic: boolean;
  hold: Hold;
  req: AbortController | null;
  opts: PushToTalkOptions;
  sink: PttDriverSink;
  deps: Required<PttDriverDeps>;
  dispatch: (ev: PttEvent) => void;
};

const clearHold = (ctx: Ctx) => {
  const h = ctx.hold;
  if (h.timer !== undefined) clearTimeout(h.timer);
  if (h.tick !== undefined) clearInterval(h.tick);
  h.offStatus?.(); h.offLevel?.();
  Object.assign(h, { timer: undefined, tick: undefined, offStatus: undefined, offLevel: undefined });
  ctx.sink.setLevel(0); ctx.sink.setElapsed(0);
};

const ensureMic = (ctx: Ctx): TalkMic => {
  if (ctx.opts.talkMic) { ctx.mic = ctx.opts.talkMic; ctx.ownsMic = false; }
  else if (!ctx.mic) { ctx.mic = ctx.deps.openMicFn(); ctx.ownsMic = true; }
  ctx.mic.resume();
  if (['closed', 'failed', 'denied'].includes(ctx.mic.status())) ctx.mic.reopen();
  return ctx.mic;
};

const failMic = (ctx: Ctx, status: TalkMicStatus, holdMs: number) => {
  const info = classifyEmptyHold(status, ctx.hold.openedDuringHold);
  ctx.deps.reportFn({ reason: info.reason, holdMs, samples: 0, audio: ctx.mic?.audioState() ?? 'none' }, ctx.deps.fetchFn);
  ctx.dispatch({ type: 'micFailed', hint: info.hint });
};

const onMicStatus = (ctx: Ctx) => (status: TalkMicStatus) => {
  if (status === 'ready') {
    ctx.hold.openingMisses = 0;
    ctx.dispatch({ type: 'micReady', now: Date.now() });
  } else if (status === 'denied' || status === 'failed') {
    failMic(ctx, status, Date.now() - ctx.hold.pressedAt);
  }
};

const beginHold = (ctx: Ctx) => {
  const mic = ensureMic(ctx);
  if (!mic.begin()) { ctx.dispatch({ type: 'abort' }); return; }
  ctx.opts.onStart?.();
  const h = ctx.hold;
  h.pressedAt = ctx.state.recordedAt;
  h.openedDuringHold = mic.status() === 'opening';
  h.offLevel = mic.onLevel(ctx.sink.setLevel);
  h.tick = setInterval(() => ctx.sink.setElapsed(Date.now() - h.pressedAt), 200);
  h.timer = setTimeout(() => ctx.dispatch({ type: 'autoStop', now: Date.now() }), PTT_MAX_MS);
  if (mic.status() === 'ready') onMicStatus(ctx)('ready');
  else h.offStatus = mic.onStatus(onMicStatus(ctx));
};

const hasNonZeroSample = (frames: Int16Array[]): boolean =>
  frames.some((f) => f.some((v) => v !== 0));

const handleEmptyHold = (ctx: Ctx, samples: number) => {
  const mic = ctx.mic;
  const audio = mic?.audioState() ?? 'none';
  const info = classifyEmptyHold(mic?.status() ?? 'failed', samples < MIN_SAMPLES && ctx.hold.openedDuringHold);
  if (mic) { if (info.reason === 'no_sound') mic.close(); mic.reopen(); }
  ctx.deps.reportFn({ reason: info.reason, holdMs: Date.now() - ctx.hold.pressedAt, samples, audio }, ctx.deps.fetchFn);
  ctx.dispatch({ type: 'error', hint: info.hint });
};

const sendAudio = async (ctx: Ctx, frames: Int16Array[], samples: number) => {
  if (samples < MIN_SAMPLES || !hasNonZeroSample(frames)) return handleEmptyHold(ctx, samples);
  const audio = bytesToBase64(encodeWav16k(concatInt16(frames, TALK_MAX_SAMPLES)));
  ctx.opts.onSendStart?.();
  const ctrl = ctx.req = new AbortController();
  try {
    const out = await transcribeTalk(audio, ctx.opts.refId, ctrl.signal, ctx.deps.fetchFn);
    if (ctx.req !== ctrl || ctrl.signal.aborted) return;
    ctx.req = null;
    if (out.ok) { ctx.dispatch({ type: 'transcribed' }); ctx.opts.onText(out.text); }
    else { ctx.opts.onSendAbort?.(); ctx.dispatch({ type: 'error', hint: out.hint }); }
  } catch { ctx.opts.onSendAbort?.(); }
};

const runReleaseWhileOpening = (ctx: Ctx, prev: PttState, ev: PttEvent) => {
  if (prev.phase !== 'opening' || ev.type !== 'release') return;
  const mic = ctx.mic;
  mic?.end(); mic?.resume();
  const holdMs = ev.now - prev.recordedAt;
  if (!prev.cancelPending && holdMs >= PTT_MIN_MS) {
    ctx.deps.reportFn({ reason: 'opening', holdMs, samples: 0, audio: mic?.audioState() ?? 'none' }, ctx.deps.fetchFn);
  }
  if (mic && ['failed', 'denied', 'closed'].includes(mic.status())) mic.reopen();
  clearHold(ctx);
};

const runEffect = (effect: PttEffect, ctx: Ctx) => {
  if (effect === 'openMic') { beginHold(ctx); return; }
  if (effect === 'closeMic') { clearHold(ctx); ctx.mic?.end(); return; }
  if (effect === 'sendMic') {
    ctx.mic?.resume();
    const { frames, samples } = ctx.mic?.end() ?? { frames: [], samples: 0 };
    clearHold(ctx);
    void sendAudio(ctx, frames, samples);
    return;
  }
  if (effect === 'abortRequest') {
    ctx.req?.abort(); ctx.req = null;
    ctx.opts.onSendAbort?.(); ctx.sink.setView((v) => ({ ...v, hint: '' }));
  }
};

const makeDriverCtx = (opts: PushToTalkOptions, sink: PttDriverSink, ov: PttDriverDeps): Ctx => ({
  state: initialPttState(), mic: opts.talkMic ?? null, ownsMic: false,
  hold: { openedDuringHold: false, pressedAt: 0, openingMisses: 0 }, req: null, opts, sink,
  deps: { fetchFn: ov.fetchFn ?? fetch, openMicFn: ov.openMicFn ?? openTalkMic, reportFn: ov.reportFn ?? reportMicFailure },
  dispatch: () => {},
});

const applyPttEvent = (ctx: Ctx, ev: PttEvent) => {
  const prev = ctx.state;
  const { state: reduced, effect } = reducePtt(prev, ev);
  const openingMiss = prev.phase === 'opening' && ev.type === 'release' && !prev.cancelPending && ev.now - prev.recordedAt >= PTT_MIN_MS;
  if (openingMiss) ctx.hold.openingMisses += 1;
  const state = openingMiss && ctx.hold.openingMisses >= 2 ? { ...reduced, hint: PTT_HINTS.MIC_DENIED } : reduced;
  ctx.state = state; ctx.sink.setView(state);
  if (state.hint) ctx.opts.onStatus?.(state.hint);
  runReleaseWhileOpening(ctx, prev, ev);
  runEffect(effect, ctx);
};

const destroyDriver = (ctx: Ctx) => {
  clearHold(ctx); ctx.req?.abort(); ctx.req = null;
  if (ctx.ownsMic) { ctx.mic?.retire(); ctx.mic = null; }
  ctx.opts.onBusyChange?.(false);
};

export const createPttDriver = (initialOpts: PushToTalkOptions, sink: PttDriverSink, overrides: PttDriverDeps = {}) => {
  const ctx = makeDriverCtx(initialOpts, sink, overrides);
  ctx.dispatch = (ev: PttEvent) => applyPttEvent(ctx, ev);
  return {
    dispatch: (ev: PttEvent) => ctx.dispatch(ev),
    setOptions: (opts: PushToTalkOptions) => {
      ctx.opts = opts;
      if (opts.talkMic) { ctx.mic = opts.talkMic; ctx.ownsMic = false; }
    },
    blur: () => { if (ctx.state.phase === 'recording' || ctx.state.phase === 'cancelling') ctx.dispatch({ type: 'abort' }); },
    hide: () => { ctx.dispatch({ type: 'abort' }); ctx.mic?.close(); },
    pageHide: () => { ctx.dispatch({ type: 'abort' }); ctx.mic?.retire(); },
    destroy: () => destroyDriver(ctx),
  };
};
