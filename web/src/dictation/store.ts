import { dictationErrorMessage, ERROR_TEXT, NOTICE_TEXT, postDictation, type DictationReply } from './api';
import {
  abortOpening, clearOpenTimer, clearReqTimer, dropFrames, dropSession, finishInsert, releaseMic, restoreOrIdle, retargetTask, type Runtime,
} from './store-runtime';
import {
  fromKeptResult, IDLE_DICTATION, MAX_RECORD_MS, MIC_OPEN_TIMEOUT_MS, REQUEST_TIMEOUT_MS, sameTarget, toKeptResult,
  type DictationDeps, type DictationSnapshot, type DictationTarget, type InsertResult, type KeptResult,
} from './store-types';
import { bytesToBase64, concatInt16, encodeWav16k, MAX_SAMPLES, MIN_SAMPLES } from './wav';

export { sameTarget };
export type { DictationDeps, DictationSnapshot, DictationTarget, InsertResult };

const fail = (r: Runtime, target: DictationTarget, error: string, autoStopped = false) => {
  const kept = r.get().keptResult;
  releaseMic(r); dropFrames(r); clearReqTimer(r); r.abort = null;
  r.publish(kept ? fromKeptResult(kept, error) : { ...IDLE_DICTATION, phase: 'error', target, error, autoStopped });
};

const finishPost = (r: Runtime, session: number, target: DictationTarget, autoStopped: boolean, reply: DictationReply) => {
  clearReqTimer(r);
  if (r.session !== session) return;
  r.abort = null; dropFrames(r);
  const currentTarget = r.get().target ?? target;
  const version = reply.corrected ? 'fixed' : 'heard';
  const edits = { fixed: reply.text, heard: reply.heard };
  r.publish({
    ...IDLE_DICTATION, phase: 'result', target: currentTarget, autoStopped,
    heard: reply.heard, fixed: reply.text, corrected: reply.corrected,
    version, edits, text: edits[version],
  });
};

const cancelOpening = (r: Runtime) => {
  r.session += 1; releaseMic(r); dropFrames(r); clearReqTimer(r); restoreOrIdle(r);
};

const stopAndSend = (r: Runtime, autoStopped: boolean) => {
  const s = r.get();
  if (s.phase === 'opening') { cancelOpening(r); return; }
  if (s.phase !== 'listening' || !s.target) return;
  const { target, keptResult } = s;
  const { frames, samples } = r;
  releaseMic(r); dropFrames(r);
  if (samples < MIN_SAMPLES) { fail(r, target, ERROR_TEXT.nothingHeard, autoStopped); return; }
  const session = r.session;
  const abort = new AbortController(); r.abort = abort;
  const wav = bytesToBase64(encodeWav16k(concatInt16(frames, MAX_SAMPLES)));
  r.publish({ ...IDLE_DICTATION, phase: 'waiting', target, autoStopped, keptResult });
  r.reqTimer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
  void r.deps.post(wav, abort.signal).then(
    (reply) => finishPost(r, session, target, autoStopped, reply),
    (err) => { if (r.session === session) fail(r, r.get().target ?? target, dictationErrorMessage(err), autoStopped); },
  );
};

const onFrame = (r: Runtime, session: number, frame: Int16Array) => {
  if (r.session !== session || r.get().phase !== 'listening' || r.samples >= MAX_SAMPLES) return;
  r.frames = [...r.frames, frame]; r.samples += frame.length;
};

const bindTimers = (r: Runtime, session: number) => {
  const startedAt = Date.now();
  r.tickTimer = setInterval(() => {
    if (r.session !== session || r.get().phase !== 'listening') return;
    r.publish({ ...r.get(), elapsedSec: Math.min(120, Math.floor((Date.now() - startedAt) / 1000)) });
  }, 1000);
  r.maxTimer = setTimeout(() => { if (r.session === session) stopAndSend(r, true); }, MAX_RECORD_MS);
};

const onMicOpened = (r: Runtime, session: number, mic: { stop: () => void }) => {
  if (r.session !== session || r.get().phase !== 'opening') { mic.stop(); return; }
  clearOpenTimer(r); r.openAbort = null;
  r.mic = mic;
  r.publish({ ...r.get(), phase: 'listening', elapsedSec: 0 });
  bindTimers(r, session);
};

const onOpenTimeout = (r: Runtime, session: number, target: DictationTarget) => {
  if (r.session !== session || r.get().phase !== 'opening') return;
  r.session += 1;
  abortOpening(r);
  fail(r, r.get().target ?? target, ERROR_TEXT.micDenied);
};

const onOpenReject = (r: Runtime, session: number, target: DictationTarget) => {
  if (r.session !== session) return;
  clearOpenTimer(r); r.openAbort = null;
  fail(r, r.get().target ?? target, ERROR_TEXT.micDenied);
};

const startSession = (r: Runtime, target: DictationTarget, keptResult?: KeptResult) => {
  const s = r.get();
  if (s.phase === 'opening' || s.phase === 'listening' || s.phase === 'waiting' || s.inserting) return;
  if (s.phase === 'result' && s.target && !keptResult) {
    if (!sameTarget(s.target, target)) r.publish({ ...s, pendingSwitch: target });
    return;
  }
  const session = r.session + 1;
  const openAbort = new AbortController();
  r.session = session; r.openAbort = openAbort; dropFrames(r); r.deps.stopSpeech();
  r.publish({ ...IDLE_DICTATION, phase: 'opening', target, keptResult });
  r.openTimer = setTimeout(() => onOpenTimeout(r, session, target), MIC_OPEN_TIMEOUT_MS);
  void r.deps.openMic((frame) => onFrame(r, session, frame), openAbort.signal).then(
    (mic) => onMicOpened(r, session, mic),
    () => onOpenReject(r, session, target),
  );
};

const applyInsert = (r: Runtime, fn: (target: DictationTarget, text: string) => InsertResult | Promise<InsertResult>) => {
  const s = r.get();
  if (s.phase !== 'result' || !s.target || s.inserting) return;
  const session = r.session;
  const res = fn(s.target, s.text);
  if (res instanceof Promise) {
    r.publish({ ...s, inserting: true, notice: '' });
    void res.then((out) => finishInsert(r, session, out), () => finishInsert(r, session, 'blocked'));
    return;
  }
  finishInsert(r, session, res);
};

const toggleVersion = (r: Runtime) => {
  const s = r.get();
  if (s.phase !== 'result' || !s.corrected) return;
  const version = s.version === 'fixed' ? 'heard' : 'fixed';
  r.publish({ ...s, version, text: s.edits[version], notice: '' });
};

const againAction = (r: Runtime) => {
  const s = r.get();
  if ((s.phase !== 'result' && s.phase !== 'error') || !s.target || s.inserting) return;
  const kept = toKeptResult(s);
  r.publish({ ...IDLE_DICTATION, target: s.target, keptResult: kept });
  startSession(r, s.target, kept);
};

const markMissing = (r: Runtime, missing: boolean) => {
  const s = r.get();
  if (s.phase !== 'result' || s.target?.kind !== 'note' || s.missingTask === missing) return;
  const notice = missing ? NOTICE_TEXT.missingTask : (s.notice === NOTICE_TEXT.missingTask ? '' : s.notice);
  r.publish({ ...s, missingTask: missing, notice });
};

const dictationMethods = (r: Runtime) => ({
  start: (target: DictationTarget) => startSession(r, target),
  stop: () => stopAndSend(r, false),
  leave: () => { if (r.get().phase === 'opening' || r.get().phase === 'listening') stopAndSend(r, false); },
  leaveIfTarget: (target: DictationTarget) => {
    const s = r.get();
    if (sameTarget(s.target, target) && (s.phase === 'opening' || s.phase === 'listening')) stopAndSend(r, false);
  },
  edit: (text: string) => { const s = r.get(); if (s.phase === 'result') r.publish({ ...s, text, edits: { ...s.edits, [s.version]: text }, notice: '' }); },
  toggleVersion: () => toggleVersion(r),
  again: () => againAction(r),
  cancelSwitch: () => { const s = r.get(); if (s.pendingSwitch) r.publish({ ...s, pendingSwitch: undefined }); },
  retargetTask: (oldId: string, newId: string, day: string, scope: 'day' | 'onward') => retargetTask(r, oldId, newId, day, scope),
  markTaskMissing: (missing: boolean) => markMissing(r, missing),
  drop: () => dropSession(r),
  applyInsert: (fn: (target: DictationTarget, text: string) => InsertResult | Promise<InsertResult>) => applyInsert(r, fn),
});

export const createDictationStore = (deps: DictationDeps) => {
  let state = IDLE_DICTATION;
  const listeners = new Set<() => void>();
  const publish = (next: DictationSnapshot) => { state = next; listeners.forEach((fn) => fn()); };
  const r: Runtime = { deps, session: 0, mic: null, frames: [], samples: 0, abort: null, openAbort: null, get: () => state, publish };
  return {
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    snapshot: () => state,
    ...dictationMethods(r),
  };
};

export const defaultPostDictation = postDictation;
