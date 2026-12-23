import { describe, it, expect } from 'vitest';
import { attemptHistory, filterAttempts } from './history';
import { summarize } from './summary';
import type { Attempt } from './attempts';

const a = (p: Partial<Attempt>): Attempt => ({
  id: Math.random().toString(36), ts: 0, day: '2026-12-10', source: 'homework', subject: 'math', skill: '进位加法',
  question: '8 + 5 =', student: '12', correct: '13', right: false, err: 'careless', ...p,
});
const list = [
  a({ ts: 1, day: '2026-12-08', question: '1 + 1 =', right: true, err: '' }),
  a({ ts: 2, day: '2026-12-09', subject: 'chinese', skill: '声调', question: '树 的拼音', student: 'shu', correct: 'shù', err: 'spelling' }),
  a({ ts: 3, day: '2026-12-10', source: 'practice', question: '2 + 3 =', right: true, err: '' }),
  a({ ts: 4, day: '2026-12-10', question: '9 + 4 =' }),
];

describe('filterAttempts (pure, D34)', () => {
  it('filters the question variant before paging', () => {
    const transfer = [a({ skill: '移多补少', question: '小明有10个，小红有4个，给几个两人一样多？' }), a({ skill: '移多补少', question: '小明给小红3个后两人一样多，原来相差多少个？' })];
    expect(attemptHistory(transfer, { variant: '求原来相差' }, { page: 1, size: 1 }).rows.map((x) => x.question)).toEqual([transfer[1].question]);
  });
  it('filters by day range (inclusive), subject, source, result and skill', () => {
    const q = (f: Parameters<typeof filterAttempts>[1]) => filterAttempts(list, f).map((x) => x.ts);
    expect(q({})).toEqual([1, 2, 3, 4]);
    expect(q({ from: '2026-12-09', to: '2026-12-09' })).toEqual([2]);
    expect(q({ from: '2026-12-10' })).toEqual([3, 4]);
    expect(q({ subject: 'chinese' })).toEqual([2]);
    expect(q({ source: 'practice' })).toEqual([3]);
    expect(q({ result: 'wrong' })).toEqual([2, 4]);
    expect(q({ result: 'right', skill: '进位加法' })).toEqual([1, 3]);
  });
});

describe('attemptHistory', () => {
  it('newest first, paged, with the total', () => {
    const p = attemptHistory(list, {}, { page: 1, size: 3 });
    expect(p.total).toBe(4);
    expect(p.rows.map((x) => x.ts)).toEqual([4, 3, 2]);
    expect(attemptHistory(list, {}, { page: 2, size: 3 }).rows.map((x) => x.ts)).toEqual([1]);
  });
  it('a re-checked sheet counts once (D18): only its latest check is listed', () => {
    const again = [a({ ts: 10, worksheetId: 'w', question: '8 + 5 =' }), a({ ts: 20, worksheetId: 'w', question: '8 + 5 =', student: '13', right: true, err: '' })];
    expect(attemptHistory(again, {}, { page: 1, size: 20 }).rows.map((x) => x.ts)).toEqual([20]);
  });
});

describe('summarize with a filter (Q4: date and subject drive the KPIs)', () => {
  it('counts only the matching attempts, after de-duplication', () => {
    const s = summarize(list, new Date(2026, 11, 10, 15), { subject: 'chinese' });
    expect(s.total).toBe(1);
    expect(s.weakest).toBe('声调');
    const r = summarize([a({ ts: 10, worksheetId: 'w', day: '2026-12-09' }), a({ ts: 20, worksheetId: 'w', day: '2026-12-10', right: true, err: '' })],
      new Date(2026, 11, 10, 15), { to: '2026-12-09' });
    expect(r.total).toBe(0); // the 12-09 check was replaced by the 12-10 one, which is outside the range
  });
});

it('B12 exposes recurring mistakes and their counts to the dashboard', { meta: { guards: ['R99.1'] } }, () => {
  const row = a({ id: 'repeat', failCount: 3 });
  expect(attemptHistory([row], {}, { page: 1, size: 20 }).rows[0]).toMatchObject({ failCount: 3 });
});
