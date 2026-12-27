// F08: one model call per question picks its notes, a few at once, with no retry. A failed, unreadable or late call
// gives undefined for its question alone, and the caller falls back to the keyword search.
import type { Subject } from '@tutor/shared';
import { callOnce, type BrainDeps } from './call';
import { parsePick, pickPrompt, type PickItem, type PickNote, type Picks } from './pick-prompt';

/** One call. Most recorded single-question picks took under 4 s; later runs recorded 7.9 s and 11.9 s, cut off here. */
export const PICK_LIMIT_MS = 10_000;
/** All the calls of one explain request (30 questions at most): the longest the explanation waits for notes. */
export const PICK_TOTAL_MS = 12_000;
/** Calls open at once in one request. At 3 s a reply, about 12 of 30 questions run out of time. */
export const PICK_CONCURRENCY = 6;

export type Picker = (subject: Subject, notes: readonly PickNote[], items: readonly PickItem[]) => Promise<Picks | undefined>;
type Limits = { limitMs: number; totalMs: number };
const LIMITS: Limits = { limitMs: PICK_LIMIT_MS, totalMs: PICK_TOTAL_MS };
type Ask = { prompt: string; ref: string; offered: number[]; ms: number; ended: AbortSignal };

// Settles only when the provider's call does, so its place stays taken until then. An aborted call may still be
// billed; callOnce records it as a failed row, with no cost because no usage came back.
const askOne = async (d: BrainDeps, { prompt, ref, offered, ms, ended }: Ask): Promise<number[] | undefined> => {
  const call = new AbortController();
  const abort = () => call.abort();
  const timer = setTimeout(abort, ms);
  ended.addEventListener('abort', abort, { once: true });
  try {
    const parse = (text: string) => call.signal.aborted ? undefined : parsePick(text, offered, 1)[0];
    return await callOnce(d, { prompt, signal: call.signal, maxRetries: 0 }, { purpose: 'note-pick', ref }, parse);
  } catch {
    return undefined; // the keyword search stands in; a failed call is already in the ledger
  } finally {
    clearTimeout(timer);
    ended.removeEventListener('abort', abort);
  }
};

// The workers share one iterator, so each takes the next item when its own call ends.
const pooled = async <T>(list: readonly T[], size: number, run: (item: T, k: number) => Promise<void>): Promise<void> => {
  const queue = list.entries();
  const worker = async () => { for (const [k, item] of queue) await run(item, k); };
  await Promise.all(Array.from({ length: Math.min(size, list.length) }, worker));
};

// Waits for the work, but no longer than `ms`; `end` then stops what is still running.
const within = (ms: number, work: Promise<void>, end: () => void) => new Promise<void>((resolve) => {
  const settle = () => { clearTimeout(timer); resolve(); };
  const timer = setTimeout(() => { end(); settle(); }, ms);
  work.then(settle, settle);
});

export const notePicker = (d: BrainDeps, ref: string, { limitMs, totalMs } = LIMITS): Picker => async (subject, notes, items) => {
  const deadline = Date.now() + totalMs;
  const request = new AbortController(); // aborted at the total limit: no call starts and no reply counts after it
  const offered = notes.map((n) => n.id);
  const picks: Picks = Array.from({ length: items.length }, () => undefined);
  const work = pooled(items, PICK_CONCURRENCY, async (item, k) => {
    const ms = Math.min(limitMs, deadline - Date.now());
    if (ms <= 0 || request.signal.aborted) return; // out of time: not asked, so not paid
    const answer = await askOne(d, { prompt: pickPrompt(subject, notes, item, d.profile), ref, offered, ms, ended: request.signal });
    if (!request.signal.aborted) picks[k] = answer;
  });
  await within(totalMs, work, () => request.abort());
  return [...picks];
};
