import { describe, expect, it } from 'vitest';
import { attemptHistory } from './history';
import { summarize } from './summary';
import type { Attempt } from './attempts';

const STEM = '数一数，有几个正方体？';
const fig = (scope: string, n: number, hash: string, part = '') => ({ key: `${scope}|${n}|${part}|${hash}`, available: true, missing: false });
const a = (p: Partial<Attempt>): Attempt => ({
  id: Math.random().toString(36), ts: 1, day: '2026-12-10', source: 'homework', subject: 'math', skill: '观察物体',
  question: STEM, student: '2', correct: '4', right: false, err: 'careless', ...p,
});

// F07 (parent-reported): two different pictures with one printed stem were listed as one row.
describe('figure.history: identity of visual questions', () => {
  it('figure.history: the same stem with two different figures (two sheets) stays two history rows', { meta: { guards: ['R185.1'] } }, () => {
    const rows = [
      a({ id: 'one', ts: 10, worksheetId: 'w1', student: '2', figure: fig('w1', 1, 'aaaa') }),
      a({ id: 'two', ts: 20, worksheetId: 'w2', student: '4', figure: fig('w2', 1, 'bbbb') }),
    ];
    expect(attemptHistory(rows, {}, { page: 1, size: 20 }).rows.map((r) => r.id).sort()).toEqual(['one', 'two']);
    expect(summarize(rows, new Date(2026, 11, 10), {}).total).toBe(2);
    expect(summarize(rows, new Date(2026, 11, 10), {}).recentMistakes).toHaveLength(2);
  });
  it('figure.history: two items of one sheet with the same stem and different figures stay apart', () => {
    const rows = [
      a({ id: 'q1', ts: 10, worksheetId: 'w1', figure: fig('w1', 1, 'aaaa') }),
      a({ id: 'q2', ts: 10, worksheetId: 'w1', figure: fig('w1', 2, 'bbbb') }),
    ];
    expect(attemptHistory(rows, {}, { page: 1, size: 20 }).total).toBe(2);
  });
  it('figure.history: a retry of one visual item (same identity) still counts once, latest wins', () => {
    const rows = [
      a({ id: 'old', ts: 10, figure: fig('lesson', 1, 'aaaa') }),
      a({ id: 'new', ts: 20, figure: fig('lesson', 1, 'aaaa') }),
    ];
    expect(attemptHistory(rows, {}, { page: 1, size: 20 }).rows.map((r) => r.id)).toEqual(['new']);
  });
  it('figure.history: a known-visual question without a figure never borrows another question\'s identity', () => {
    const rows = [
      a({ id: 'has', ts: 10, figure: fig('w1', 1, 'aaaa') }),
      a({ id: 'gap', ts: 20, figure: { key: 'w2|1||', available: false, missing: true } }),
      a({ id: 'text', ts: 30 }),
    ];
    expect(attemptHistory(rows, {}, { page: 1, size: 20 }).rows.map((r) => r.id).sort()).toEqual(['gap', 'has', 'text']);
  });
  it('figure.history: text-only behaviour is unchanged (same stem still dedupes)', () => {
    const rows = [a({ id: 'x', ts: 10 }), a({ id: 'y', ts: 20 })];
    expect(attemptHistory(rows, {}, { page: 1, size: 20 }).rows.map((r) => r.id)).toEqual(['y']);
  });
});
