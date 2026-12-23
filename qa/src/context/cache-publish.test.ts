// Delivery record publication (R231): each interleaving is forced by running the "second process" from inside one fs call.
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { claimRecord, markDelivered } from './cache';

type Point = 'writeFileSync' | 'readFileSync' | 'linkSync' | 'renameSync';
const seam = vi.hoisted(() => ({ at: '', run: (): void => undefined }));
/** Runs the armed action once: after a read (the caller still holds the old content), before any other call. */
vi.mock('node:fs', async (original) => {
  const fs = await original<Record<string, (...a: unknown[]) => unknown>>();
  const fire = (name: string) => {
    if (seam.at !== name) return;
    seam.at = '';
    seam.run();
  };
  const tap = (name: string) => (...args: unknown[]) => {
    if (name !== 'readFileSync') fire(name);
    const out = fs[name](...args);
    if (name === 'readFileSync') fire(name);
    return out;
  };
  return { ...fs, ...Object.fromEntries(['writeFileSync', 'readFileSync', 'linkSync', 'renameSync'].map((n) => [n, tap(n)])) };
});
afterEach(() => { seam.at = ''; });

const arm = (at: Point, run: () => void) => Object.assign(seam, { at, run });
const tmp = () => mkdtempSync(join(tmpdir(), 'ctx-publish-'));
const PENDING = /^pending [1-9]\d* \d+\n$/;
const stale = () => `pending 1 ${Date.now() - 30_001}\n`;
const staleRecord = (dir: string) => {
  claimRecord(dir, 'k');
  const path = join(dir, readdirSync(dir)[0]);
  writeFileSync(path, stale());
  return path;
};
/** Claims `k` while a second claim of `k` runs at `at`; returns [first won, second won]. */
const interleaved = (dir: string, at: Point) => {
  const second: boolean[] = [];
  arm(at, () => { second.push(claimRecord(dir, 'k')); });
  const first = claimRecord(dir, 'k');
  return [first, ...second];
};
const winners = (claims: boolean[]) => [claims.length, claims.filter(Boolean).length];

describe('delivery record publication', () => {
  it('a second claim made while the first record is being written leaves exactly one winner', { meta: { guards: ['R231.1'] } }, () => {
    const dir = tmp();
    expect(winners(interleaved(dir, 'writeFileSync'))).toEqual([2, 1]);
    expect(readdirSync(dir).map((n) => readFileSync(join(dir, n), 'utf8'))).toEqual([expect.stringMatching(PENDING)]);
  });

  it('a stale record reclaimed by another process after it was read is not reclaimed twice', { meta: { guards: ['R231.2'] } }, () => {
    const dir = tmp();
    staleRecord(dir);
    expect(winners(interleaved(dir, 'readFileSync'))).toEqual([2, 1]);
  });

  it('a claim arriving while a stale record is being replaced loses', { meta: { guards: ['R231.3'] } }, () => {
    const dir = tmp();
    staleRecord(dir);
    expect(winners(interleaved(dir, 'renameSync'))).toEqual([2, 1]);
  });

  it('a lock left by a reclaimer that died never blocks the brief', { meta: { guards: ['R231.4'] } }, () => {
    for (const left of [stale(), '', 'garbage']) {
      const dir = tmp();
      writeFileSync(`${staleRecord(dir)}.lock`, left);
      expect(claimRecord(dir, 'k')).toBe(true);
      expect(readdirSync(dir).filter((n) => !n.endsWith('.rec'))).toEqual([]);
    }
  });

  it('a failed publication throws and leaves no temporary file', { meta: { guards: ['R231.5'] } }, () => {
    const dir = tmp();
    arm('linkSync', () => { throw new Error('no hard links here'); });
    expect(() => claimRecord(dir, 'k')).toThrow('no hard links here');
    expect(readdirSync(dir)).toEqual([]);
  });

  it('leaves only 0600 records behind after a win, a loss, a reclaim and an acknowledgement', { meta: { guards: ['R231.6'] } }, () => {
    const dir = tmp();
    const path = staleRecord(dir);
    expect([claimRecord(dir, 'k'), claimRecord(dir, 'k')]).toEqual([true, false]);
    markDelivered(dir, 'k', 'k');
    expect(readdirSync(dir).map((n) => join(dir, n))).toEqual([path]);
    expect(statSync(path).mode & 0o777).toBe(0o600);
  });
});
