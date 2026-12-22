// Expiry cleanup for abandoned figure staging (T107 review #12): run once at server start and then on a bounded, unref'd
// interval, so an upload nobody linked is removed without waiting for a later valid stage. Clock and timer are injectable.
import type { Db } from '../store/db';
import { purgeExpired } from './store';

const SWEEP_EVERY_MS = 5 * 60 * 1000;

type Timer = { unref(): unknown };
export type SweepOptions = {
  now?: () => Date;
  schedule?: (fn: () => void, ms: number) => Timer;
  cancel?: (timer: Timer) => void;
};

const sweep = (db: Db, dataDir: string, now: () => Date): void => {
  try { purgeExpired(db, dataDir, now()); } catch { /* a failed sweep only delays cleanup to the next one */ }
};

// Returns the function that stops the interval (called when the server closes).
export const startSweeper = (db: Db, dataDir: string, opts: SweepOptions = {}): (() => void) => {
  const { now = () => new Date(), schedule = (fn, ms) => setInterval(fn, ms), cancel = (t) => clearInterval(t as ReturnType<typeof setInterval>) } = opts;
  sweep(db, dataDir, now);
  const timer = schedule(() => sweep(db, dataDir, now), SWEEP_EVERY_MS);
  timer.unref();
  return () => cancel(timer);
};
