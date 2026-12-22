import { OFF } from '../../backend/src/figures/feature';
import { describe, expect, it } from 'vitest';
import { openDb } from '../../backend/src/store/db';
import { listAttempts } from '../../backend/src/memory/attempts';
import { loadSettings } from '../../backend/src/settings/repo';
import { recentUsage } from '../../backend/src/usage/ledger';
import { applySeed, SEED_CHILD, seedAttempts, seedUsage } from './seed';

const now = new Date('2026-12-11T10:00:00+08:00');

describe('seed: synthetic history so the parent pages have something to show', () => {
  it('attempts span three days, both sources, three subjects, right and wrong, unique ids', () => {
    const a = seedAttempts(now);
    expect(new Set(a.map((x) => x.day)).size).toBe(3);
    expect(new Set(a.map((x) => x.source))).toEqual(new Set(['homework', 'practice']));
    expect(new Set(a.map((x) => x.subject))).toEqual(new Set(['math', 'english', 'chinese']));
    expect(a.some((x) => x.right) && a.some((x) => !x.right)).toBe(true);
    expect(new Set(a.map((x) => x.id)).size).toBe(a.length);
  });
  it('is deterministic for the same clock', () => {
    expect(seedAttempts(now)).toEqual(seedAttempts(now));
    expect(seedUsage(now)).toEqual(seedUsage(now));
  });
  it('applySeed writes settings, attempts and usage into a fresh DB', () => {
    const db = openDb(':memory:');
    applySeed(db, now);
    expect(loadSettings(db).childName).toBe(SEED_CHILD);
    expect(listAttempts(db, OFF)).toHaveLength(seedAttempts(now).length);
    expect(recentUsage(db, 100)).toHaveLength(seedUsage(now).length);
  });
  it('has more than one page (20 rows) of model calls, so the parent lists can be paged (J9)', () => {
    expect(seedUsage(now).length).toBeGreaterThan(20);
  });
});
