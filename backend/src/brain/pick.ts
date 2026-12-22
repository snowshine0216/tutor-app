// F08: one short model call per question picks its notes, a few at once. A failed, unreadable or slow call gives
// undefined for its question alone, and the caller falls back to the keyword search.
import type { Subject } from '@tutor/shared';
import { callAndParse, type BrainDeps } from './call';
import { parsePick, pickPrompt, type PickItem, type PickNote, type Picks } from './pick-prompt';

/** One call: about three times the slowest of 62 recorded single-question picks (3.6 s). */
export const PICK_LIMIT_MS = 10_000;
/** All the calls of one explain request (30 questions at most): the longest the explanation waits for notes. */
export const PICK_TOTAL_MS = 12_000;
/** 30 questions are five rounds, well inside the total at the recorded 1.4 s (nine calls in ten), in a small burst. */
export const PICK_CONCURRENCY = 6;

export type Picker = (subject: Subject, notes: readonly PickNote[], items: readonly PickItem[]) => Promise<Picks | undefined>;
type Limits = { limitMs: number; totalMs: number };
const LIMITS: Limits = { limitMs: PICK_LIMIT_MS, totalMs: PICK_TOTAL_MS };

// A late call is left to finish: the provider bills it either way, and callOnce logs what it cost.
const within = <T>(ms: number, work: Promise<T>) => new Promise<T | undefined>((resolve) => {
  const timer = setTimeout(() => resolve(undefined), ms);
  const settle = (value: T | undefined) => { clearTimeout(timer); resolve(value); };
  work.then(settle, () => settle(undefined));
});

// The workers share one iterator, so each takes the next item when its own call ends.
const pooled = async <T, R>(list: readonly T[], size: number, run: (item: T) => Promise<R>): Promise<R[]> => {
  const results = new Array<R>(list.length);
  const queue = list.entries();
  const worker = async () => { for (const [k, item] of queue) results[k] = await run(item); };
  await Promise.all(Array.from({ length: Math.min(size, list.length) }, worker));
  return results;
};

export const notePicker = (d: BrainDeps, ref: string, { limitMs, totalMs } = LIMITS): Picker => (subject, notes, items) => {
  const deadline = Date.now() + totalMs;
  const offered = notes.map((n) => n.id);
  const parse = (raw: string) => parsePick(raw, offered, 1)[0];
  return pooled(items, PICK_CONCURRENCY, async (item) => {
    const ms = Math.min(limitMs, deadline - Date.now());
    if (ms <= 0) return undefined; // out of time: not asked, so not paid
    return within(ms, callAndParse(d, { prompt: pickPrompt(subject, notes, item) }, parse, { purpose: 'note-pick', ref }));
  });
};
