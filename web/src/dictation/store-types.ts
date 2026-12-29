import type { DictationReply } from './api';

export const MAX_RECORD_MS = 120_000;
export const MIC_OPEN_TIMEOUT_MS = 10_000;
export const REQUEST_TIMEOUT_MS = 60_000;
export const INSERT_COOLDOWN_MS = 650;

export type DictationTarget =
  | { kind: 'diary'; day: string }
  | { kind: 'note'; day: string; taskId: string };

type DictationPhase = 'idle' | 'opening' | 'listening' | 'waiting' | 'result' | 'error';
export type InsertResult = 'ok' | 'too_long' | 'missing' | 'blocked';

export type KeptResult = {
  target: DictationTarget;
  autoStopped: boolean;
  heard: string;
  fixed: string;
  corrected: boolean;
  version: 'fixed' | 'heard';
  edits: { fixed: string; heard: string };
  text: string;
};

export type DictationSnapshot = {
  phase: DictationPhase;
  target: DictationTarget | null;
  elapsedSec: number;
  autoStopped: boolean;
  heard: string;
  fixed: string;
  corrected: boolean;
  version: 'fixed' | 'heard';
  edits: { fixed: string; heard: string };
  text: string;
  error: string;
  notice: string;
  keptResult?: KeptResult;
  pendingSwitch?: DictationTarget;
  missingTask?: boolean;
  inserting?: boolean;
};

export type DictationDeps = {
  openMic: (onFrame: (frame: Int16Array) => void, signal?: AbortSignal) => Promise<{ stop: () => void }>;
  post: (audioBase64: string, signal: AbortSignal) => Promise<DictationReply>;
  stopSpeech: () => void;
};

export const sameTarget = (a: DictationTarget | null, b: DictationTarget | null): boolean => {
  if (!a || !b || a.kind !== b.kind || a.day !== b.day) return false;
  return a.kind === 'diary' || (b.kind === 'note' && a.taskId === b.taskId);
};

export const remapTarget = (
  target: DictationTarget | null | undefined,
  oldId: string,
  newId: string,
  day: string,
  scope: 'day' | 'onward',
): { next: DictationTarget | null | undefined; changed: boolean } => {
  if (!target || target.kind !== 'note' || target.taskId !== oldId) return { next: target, changed: false };
  const hit = scope === 'day' ? target.day === day : target.day >= day;
  return hit ? { next: { ...target, taskId: newId }, changed: true } : { next: target, changed: false };
};

export const toKeptResult = (s: DictationSnapshot): KeptResult | undefined => {
  if (s.phase !== 'result' || !s.target) return undefined;
  return {
    target: s.target, autoStopped: s.autoStopped,
    heard: s.heard, fixed: s.fixed, corrected: s.corrected,
    version: s.version, edits: s.edits, text: s.text,
  };
};

export const fromKeptResult = (kept: KeptResult, notice = ''): DictationSnapshot => ({
  ...IDLE_DICTATION, phase: 'result', ...kept, notice,
});

export const IDLE_DICTATION: DictationSnapshot = {
  phase: 'idle', target: null, elapsedSec: 0, autoStopped: false,
  heard: '', fixed: '', corrected: false, version: 'fixed',
  edits: { fixed: '', heard: '' }, text: '', error: '', notice: '',
};
