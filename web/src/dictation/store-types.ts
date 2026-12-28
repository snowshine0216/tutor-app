import type { DictationReply } from './api';

export const MAX_RECORD_MS = 120_000;
export const REQUEST_TIMEOUT_MS = 60_000;

export type DictationTarget =
  | { kind: 'diary'; day: string }
  | { kind: 'note'; day: string; taskId: string };

export type DictationPhase = 'idle' | 'listening' | 'waiting' | 'result' | 'error';
export type InsertResult = 'ok' | 'too_long' | 'missing';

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
};

export type DictationDeps = {
  openMic: (onFrame: (frame: Int16Array) => void) => Promise<{ stop: () => void }>;
  post: (audioBase64: string, signal: AbortSignal) => Promise<DictationReply>;
  stopSpeech: () => void;
};

export const sameTarget = (a: DictationTarget | null, b: DictationTarget | null): boolean => {
  if (!a || !b || a.kind !== b.kind || a.day !== b.day) return false;
  return a.kind === 'diary' || (b.kind === 'note' && a.taskId === b.taskId);
};

export const IDLE_DICTATION: DictationSnapshot = {
  phase: 'idle', target: null, elapsedSec: 0, autoStopped: false,
  heard: '', fixed: '', corrected: false, version: 'fixed',
  edits: { fixed: '', heard: '' }, text: '', error: '', notice: '',
};
