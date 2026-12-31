// One microphone per talk (T189): opened inside the start tap, keeps frames only between begin/end.
import { openMic, setAudioSession, type Mic } from '../audio/mic';

export type TalkMicStatus = 'opening' | 'ready' | 'denied' | 'failed' | 'closed';
export type TalkAudioState = 'running' | 'suspended' | 'interrupted' | 'closed' | 'none';
type TalkFrames = { frames: Int16Array[]; samples: number };

export type TalkMicDeps = {
  createCtx?: () => AudioContext | undefined;
  setSession?: (type: 'play-and-record' | 'playback') => void;
  openMic?: typeof openMic;
};

export type TalkMic = {
  status: () => TalkMicStatus;
  audioState: () => TalkAudioState;
  begin: () => boolean;
  end: () => TalkFrames;
  resume: () => void;
  reopen: () => void;
  close: () => void;
  block: () => void;
  unblock: () => void;
  retire: () => void;
  onLevel: (cb: (level: number) => void) => () => void;
  onStatus: (cb: (status: TalkMicStatus) => void) => () => void;
};

const TALK_MAX_SAMPLES = 60 * 16_000;
const defaultCtx = (): AudioContext | undefined => {
  try { return new AudioContext(); } catch { return undefined; }
};
const toAudioState = (ctx?: AudioContext): TalkAudioState => {
  if (!ctx) return 'none';
  const s = ctx.state as string;
  if (s === 'running' || s === 'suspended' || s === 'interrupted' || s === 'closed') return s;
  return 'none';
};
const isDenied = (err: unknown) => {
  const name = err instanceof Error ? err.name : (err as { name?: unknown } | null)?.name;
  return name === 'NotAllowedError' || name === 'PermissionDeniedError';
};

type Slot = {
  gen: number; holdId: number; status: TalkMicStatus; ctx?: AudioContext; mic?: Mic;
  openAbort?: AbortController; keeping: boolean; blocked: boolean; retired: boolean;
  frames: Int16Array[]; samples: number;
  levels: Set<(v: number) => void>; listeners: Set<(s: TalkMicStatus) => void>;
};

const setStatus = (slot: Slot, next: TalkMicStatus) => {
  if (slot.status === next) return;
  slot.status = next;
  slot.listeners.forEach((cb) => cb(next));
};

const teardown = (slot: Slot, setSession: (t: 'play-and-record' | 'playback') => void, next: TalkMicStatus) => {
  slot.gen += 1;
  slot.keeping = false;
  slot.frames = [];
  slot.samples = 0;
  slot.openAbort?.abort();
  slot.openAbort = undefined;
  const { mic, ctx } = slot;
  slot.mic = undefined;
  slot.ctx = undefined;
  mic?.stop();
  setSession('playback');
  void ctx?.close().catch(() => undefined);
  setStatus(slot, next);
};

const attachMic = (slot: Slot, deps: Required<TalkMicDeps>, ctx: AudioContext, gen: number, signal: AbortSignal) => {
  const onFrame = (frame: Int16Array, hold?: number) => {
    if (!slot.keeping || slot.gen !== gen || slot.samples >= TALK_MAX_SAMPLES) return;
    if (hold !== undefined && hold !== slot.holdId) return;
    slot.frames.push(frame);
    slot.samples += frame.length;
  };
  const onLevel = (lvl: number) => { if (slot.gen === gen) slot.levels.forEach((cb) => cb(lvl)); };
  void deps.openMic(ctx, onFrame, onLevel, signal).then((mic) => {
    if (slot.retired || slot.blocked || slot.gen !== gen || slot.status === 'closed') { mic.stop(); return; }
    slot.mic = mic;
    mic.setHold?.(slot.keeping ? slot.holdId : 0);
    setStatus(slot, 'ready');
  }).catch((err: unknown) => {
    if (slot.retired || slot.gen !== gen || slot.status === 'closed') return;
    teardown(slot, deps.setSession, isDenied(err) ? 'denied' : 'failed');
  });
};

const startOpen = (slot: Slot, deps: Required<TalkMicDeps>) => {
  const ctx = deps.createCtx();
  if (!ctx) { setStatus(slot, 'failed'); return; }
  const gen = ++slot.gen;
  const abort = new AbortController();
  slot.ctx = ctx; slot.openAbort = abort;
  setStatus(slot, 'opening');
  deps.setSession('play-and-record');
  void ctx.resume().catch(() => undefined);
  attachMic(slot, deps, ctx, gen, abort.signal);
};

const subscribe = <T,>(set: Set<T>, cb: T) => { set.add(cb); return () => { set.delete(cb); }; };

const resumeCtx = (slot: Slot) => {
  const ctx = slot.ctx;
  if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => undefined);
};

const canReopen = (s: TalkMicStatus) => s === 'closed' || s === 'failed' || s === 'denied';
const endFrames = (slot: Slot): TalkFrames => {
  slot.keeping = false;
  slot.mic?.setHold?.(++slot.holdId);
  const out = { frames: slot.frames, samples: slot.samples };
  slot.frames = []; slot.samples = 0;
  return out;
};

const beginHold = (slot: Slot): boolean => {
  if (slot.retired || slot.blocked) return false;
  slot.keeping = true; slot.frames = []; slot.samples = 0;
  slot.mic?.setHold?.(++slot.holdId);
  return true;
};

const closeSlot = (slot: Slot, deps: Required<TalkMicDeps>) => {
  if (slot.status !== 'closed') teardown(slot, deps.setSession, 'closed');
};

const createHandle = (slot: Slot, deps: Required<TalkMicDeps>): TalkMic => ({
  status: () => slot.status,
  audioState: () => (slot.status === 'closed' ? 'closed' : toAudioState(slot.ctx)),
  begin: () => beginHold(slot),
  end: () => endFrames(slot),
  resume: () => { if (!slot.retired && !slot.blocked) resumeCtx(slot); },
  reopen: () => { if (!slot.retired && !slot.blocked && canReopen(slot.status)) startOpen(slot, deps); },
  close: () => closeSlot(slot, deps),
  block: () => { slot.blocked = true; closeSlot(slot, deps); },
  unblock: () => { if (!slot.retired) slot.blocked = false; },
  retire: () => { slot.retired = true; slot.blocked = true; closeSlot(slot, deps); },
  onLevel: (cb) => subscribe(slot.levels, cb),
  onStatus: (cb) => subscribe(slot.listeners, cb),
});

export const openTalkMic = (overrides: TalkMicDeps = {}): TalkMic => {
  const deps: Required<TalkMicDeps> = { createCtx: defaultCtx, setSession: setAudioSession, openMic, ...overrides };
  const slot: Slot = { gen: 0, holdId: 0, status: 'closed', keeping: false, blocked: false, retired: false, frames: [], samples: 0, levels: new Set(), listeners: new Set() };
  startOpen(slot, deps);
  return createHandle(slot, deps);
};
