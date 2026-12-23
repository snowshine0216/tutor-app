import { describe, it, expect } from 'vitest';
import { fillDays, dayKey, PURPOSE_ZH, barPct } from './view';

describe('costs view helpers', () => {
  it('dayKey formats local dates as YYYY-MM-DD', () => expect(dayKey(new Date(2026, 0, 5, 23))).toBe('2026-01-05'));
  it('fillDays returns every day from since to now, zero where nothing was spent', () => {
    const since = new Date(2026, 11, 8).getTime();
    const out = fillDays(since, new Date(2026, 11, 10, 15), [{ key: '2026-12-09', cny: 1.5, usd: 0.2, calls: 3 }]);
    expect(out).toEqual([
      { key: '2026-12-08', cny: 0, usd: 0, calls: 0 },
      { key: '2026-12-09', cny: 1.5, usd: 0.2, calls: 3 },
      { key: '2026-12-10', cny: 0, usd: 0, calls: 0 },
    ]);
  });
  it('barPct scales to the max, with 0 for an all-zero chart', () => {
    expect(barPct(2, 4)).toBe(50);
    expect(barPct(0, 0)).toBe(0);
  });
  it('names every purpose in Chinese', () => {
    expect(['grade', 'regrade', 'practice', 'voice', 'lab', 'ping', 'explain', 'note-pick'].every((p) => PURPOSE_ZH[p])).toBe(true);
  });
});
