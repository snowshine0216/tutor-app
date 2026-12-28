import {
  dictationErrorMessage, ERROR_TEXT, NOTICE_TEXT, postDictation, type DictationReply,
} from './api';
import {
  IDLE_DICTATION, MAX_RECORD_MS, REQUEST_TIMEOUT_MS, sameTarget,
  type DictationDeps, type DictationPhase, type DictationSnapshot, type DictationTarget, type InsertResult,
} from './store-types';
import { bytesToBase64, concatInt16, encodeWav16k, MAX_SAMPLES, MIN_SAMPLES } from './wav';

export { sameTarget };
export type { DictationDeps, DictationSnapshot, DictationTarget, InsertResult };

type Runtime = {
  deps: DictationDeps;
  session: number;
  mic: { stop: () => void } | null;
  frames: Int16Array[];
  samples: number;
  abort: AbortController | null;
  maxTimer?: ReturnType<typeof setTimeout>;
  tickTimer?: ReturnType<typeof setInterval>;
  reqTimer?: ReturnType<typeof setTimeout>;
  get: () => DictationSnapshot;
  publish: (next: DictationSnapshot) => void;
};

const clearRecTimers = (r: Runtime) => {
  if (r.maxTimer !== undefined) { clearTimeout(r.maxTimer); r.maxTimer = undefined; }
  if (r.tickTimer !== undefined) { clearInterval(r.tickTimer); r.tickTimer = undefined; }
};

const clearReqTimer = (r: Runtime) => {
  if (r.reqTimer !== undefined) { clearTimeout(r.reqTimer); r.reqTimer = undefined; }
};

const releaseMic = (r: Runtime) => {
  clearRecTimers(r);
  const mic = r.mic;
  r.mic = null;
  mic?.stop();
};

const dropFrames = (r: Runtime) => { r.frames = []; r.samples = 0; };

const fail = (r: Runtime, target: DictationTarget, error: string, autoStopped = false) => {
  releaseMic(r); dropFrames(r); clearReqTimer(r); r.abort = null;
  r.publish({ ...IDLE_DICTATION, phase: 'error', target, error, autoStopped });
};

const finishPost = (r: Runtime, session: number, target: DictationTarget, autoStopped: boolean, reply: DictationReply) => {
  clearReqTimer(r);
  if (r.session !== session) return;
  r.abort = null;
  dropFrames(r);
  const version = reply.corrected ? 'fixed' : 'heard';
  const edits = { fixed: reply.text, heard: reply.heard };
  r.publish({
    ...IDLE_DICTATION, phase: 'result', target, autoStopped,
    heard: reply.heard, fixed: reply.text, corrected: reply.corrected,
    version, edits, text: edits[version],
  });
};

const stopAndSend = (r: Runtime, autoStopped: boolean) => {
  const s = r.get();
  if (s.phase !== 'listening' || !s.target) return;
  const { target } = s;
  const { frames, samples } = r;
  releaseMic(r);
  dropFrames(r);
  if (samples < MIN_SAMPLES) { fail(r, target, ERROR_TEXT.nothingHeard, autoStopped); return; }
  const session = r.session;
  const abort = new AbortController();
  r.abort = abort;
  const wav = bytesToBase64(encodeWav16k(concatInt16(frames, MAX_SAMPLES)));
  r.publish({ ...IDLE_DICTATION, phase: 'waiting', target, autoStopped });
  r.reqTimer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
  void r.deps.post(wav, abort.signal).then(
    (reply) => finishPost(r, session, target, autoStopped, reply),
    (err) => { if (r.session === session) fail(r, target, dictationErrorMessage(err), autoStopped); },
  );
};

const onFrame = (r: Runtime, session: number, frame: Int16Array) => {
  if (r.session !== session || r.get().phase !== 'listening' || r.samples >= MAX_SAMPLES) return;
  r.frames = [...r.frames, frame];
  r.samples += frame.length;
};

const bindTimers = (r: Runtime, session: number) => {
  const startedAt = Date.now();
  r.tickTimer = setInterval(() => {
    if (r.session !== session || r.get().phase !== 'listening') return;
    r.publish({ ...r.get(), elapsedSec: Math.min(120, Math.floor((Date.now() - startedAt) / 1000)) });
  }, 1000);
  r.maxTimer = setTimeout(() => { if (r.session === session) stopAndSend(r, true); }, MAX_RECORD_MS);
};

const startSession = (r: Runtime, target: DictationTarget) => {
  const s = r.get();
  if (s.phase === 'listening' || s.phase === 'waiting') return;
  const session = r.session + 1;
  r.session = session;
  dropFrames(r);
  r.deps.stopSpeech();
  r.publish({ ...IDLE_DICTATION, phase: 'listening', target });
  bindTimers(r, session);
  void r.deps.openMic((frame) => onFrame(r, session, frame)).then(
    (mic) => { if (r.session !== session || r.get().phase !== 'listening') mic.stop(); else r.mic = mic; },
    () => { if (r.session === session) fail(r, target, ERROR_TEXT.micDenied); },
  );
};

const editResult = (r: Runtime, text: string) => {
  const s = r.get();
  if (s.phase !== 'result') return;
  r.publish({ ...s, text, edits: { ...s.edits, [s.version]: text }, notice: '' });
};

const toggleVersion = (r: Runtime) => {
  const s = r.get();
  if (s.phase !== 'result' || !s.corrected) return;
  const version = s.version === 'fixed' ? 'heard' : 'fixed';
  r.publish({ ...s, version, text: s.edits[version], notice: '' });
};

const applyInsert = (r: Runtime, fn: (target: DictationTarget, text: string) => InsertResult) => {
  const s = r.get();
  if (s.phase !== 'result' || !s.target) return;
  const res = fn(s.target, s.text);
  if (res === 'too_long') { r.publish({ ...s, notice: NOTICE_TEXT.tooLong }); return; }
  if (res === 'missing') { r.publish({ ...s, notice: NOTICE_TEXT.missingTask }); return; }
  r.publish(IDLE_DICTATION);
};

const dropSession = (r: Runtime) => {
  r.session += 1;
  releaseMic(r); dropFrames(r); clearReqTimer(r);
  r.abort?.abort(); r.abort = null;
  r.publish(IDLE_DICTATION);
};

const dictationMethods = (r: Runtime) => ({
  start: (target: DictationTarget) => startSession(r, target),
  stop: () => stopAndSend(r, false),
  leave: () => { if (r.get().phase === 'listening') stopAndSend(r, false); },
  edit: (text: string) => editResult(r, text),
  toggleVersion: () => toggleVersion(r),
  again: () => {
    const s = r.get();
    if ((s.phase !== 'result' && s.phase !== 'error') || !s.target) return;
    r.publish(IDLE_DICTATION);
    startSession(r, s.target);
  },
  drop: () => dropSession(r),
  applyInsert: (fn: (target: DictationTarget, text: string) => InsertResult) => applyInsert(r, fn),
});

export const createDictationStore = (deps: DictationDeps) => {
  let state = IDLE_DICTATION;
  const listeners = new Set<() => void>();
  const publish = (next: DictationSnapshot) => { state = next; listeners.forEach((fn) => fn()); };
  const r: Runtime = { deps, session: 0, mic: null, frames: [], samples: 0, abort: null, get: () => state, publish };
  return {
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    snapshot: () => state,
    ...dictationMethods(r),
  };
};

export const defaultPostDictation = postDictation;
