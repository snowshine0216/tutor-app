import { NOTICE_TEXT } from './api';
import {
  fromKeptResult, IDLE_DICTATION, remapTarget, type DictationDeps, type DictationSnapshot,
  type DictationTarget, type InsertResult,
} from './store-types';

export type Runtime = {
  deps: DictationDeps;
  session: number;
  mic: { stop: () => void } | null;
  frames: Int16Array[];
  samples: number;
  abort: AbortController | null;
  openAbort: AbortController | null;
  openTimer?: ReturnType<typeof setTimeout>;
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
export const clearOpenTimer = (r: Runtime) => {
  if (r.openTimer !== undefined) { clearTimeout(r.openTimer); r.openTimer = undefined; }
};
export const abortOpening = (r: Runtime) => {
  clearOpenTimer(r);
  const ctrl = r.openAbort; r.openAbort = null; ctrl?.abort();
};
export const clearReqTimer = (r: Runtime) => {
  if (r.reqTimer !== undefined) { clearTimeout(r.reqTimer); r.reqTimer = undefined; }
};
export const releaseMic = (r: Runtime) => {
  clearRecTimers(r); abortOpening(r);
  const mic = r.mic; r.mic = null; mic?.stop();
};
export const dropFrames = (r: Runtime) => { r.frames = []; r.samples = 0; };

export const restoreOrIdle = (r: Runtime, notice = '') => {
  const kept = r.get().keptResult;
  r.publish(kept ? fromKeptResult(kept, notice) : IDLE_DICTATION);
};

export const finishInsert = (r: Runtime, session: number, res: InsertResult) => {
  const s = r.get();
  if (r.session !== session || s.phase !== 'result') return;
  if (res === 'too_long') { r.publish({ ...s, inserting: false, notice: NOTICE_TEXT.tooLong }); return; }
  if (res === 'missing') { r.publish({ ...s, inserting: false, missingTask: true, notice: NOTICE_TEXT.missingTask }); return; }
  if (res === 'blocked') { r.publish({ ...s, inserting: false, notice: NOTICE_TEXT.insertFailed }); return; }
  r.publish(IDLE_DICTATION);
};

export const retargetTask = (r: Runtime, oldId: string, newId: string, day: string, scope: 'day' | 'onward') => {
  const s = r.get();
  const main = remapTarget(s.target, oldId, newId, day, scope);
  const keptT = remapTarget(s.keptResult?.target, oldId, newId, day, scope);
  const sw = remapTarget(s.pendingSwitch, oldId, newId, day, scope);
  if (!main.changed && !keptT.changed && !sw.changed) return;
  r.publish({
    ...s,
    target: main.next ?? null,
    keptResult: s.keptResult && keptT.next ? { ...s.keptResult, target: keptT.next } : s.keptResult,
    pendingSwitch: sw.next ?? undefined,
    missingTask: main.changed ? false : s.missingTask,
    notice: main.changed && s.notice === NOTICE_TEXT.missingTask ? '' : s.notice,
  });
};

export const dropSession = (r: Runtime) => {
  r.session += 1; releaseMic(r); dropFrames(r); clearReqTimer(r);
  r.abort?.abort(); r.abort = null; r.publish(IDLE_DICTATION);
};
