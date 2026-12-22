// F08: one model call picks the notes of a batch of questions. A failed, unreadable or slow call gives undefined,
// and the caller falls back to the keyword search: the explanation never waits longer than the limit.
import type { Subject } from '@tutor/shared';
import { callAndParse, type BrainDeps } from './call';
import { parsePick, pickPrompt, type PickItem, type PickNote, type Picks } from './pick-prompt';

/** About twice the slowest recorded explanation call with this model and effort (4.9 s). */
export const PICK_LIMIT_MS = 10_000;

export type Picker = (subject: Subject, notes: readonly PickNote[], items: readonly PickItem[]) => Promise<Picks | undefined>;

// A late call is left to finish: the provider bills it either way, and callOnce logs what it cost.
const within = <T>(ms: number, work: Promise<T>) => new Promise<T | undefined>((resolve) => {
  const timer = setTimeout(() => resolve(undefined), ms);
  const settle = (value: T | undefined) => { clearTimeout(timer); resolve(value); };
  work.then(settle, () => settle(undefined));
});

export const notePicker = (d: BrainDeps, ref: string, limitMs = PICK_LIMIT_MS): Picker => (subject, notes, items) => {
  const offered = notes.map((n) => n.id);
  const parse = (raw: string) => parsePick(raw, offered, items.length);
  return within(limitMs, callAndParse(d, { prompt: pickPrompt(subject, notes, items) }, parse, { purpose: 'note-pick', ref }));
};
