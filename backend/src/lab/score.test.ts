import { describe, it, expect } from 'vitest';
import { scoreRun, aggregate } from './score';

const truth = [{ n: 1, answer: '12' }, { n: 2, answer: '十三' }, { n: 3, answer: 'Apple.' }, { n: 4, answer: '>' }];
const read = (n: number, student_answer: string) => ({ n, question: 'q', student_answer });

describe('scoreRun (normalized exact match per item)', () => {
  it('normalizes 十三/13, spacing, case and punctuation', () => {
    const s = scoreRun(truth, [read(1, ' 12 '), read(2, '13'), read(3, 'apple'), read(4, '＞')]);
    expect(s).toMatchObject({ correct: 4, total: 4, accuracy: 1, extra: 0 });
  });
  it('a misread item counts wrong and is listed', () => {
    const s = scoreRun(truth, [read(1, '12'), read(2, '13'), read(3, 'apple'), read(4, '<')]);
    expect(s.correct).toBe(3);
    expect(s.accuracy).toBe(0.75);
    expect(s.items[3]).toEqual({ n: 4, expected: '>', got: '<', ok: false });
  });
  it('item count mismatch: missing items count wrong, extra items are counted separately', () => {
    const s = scoreRun(truth, [read(1, '12'), read(2, '13'), read(9, 'x'), read(10, 'y')]);
    expect(s).toMatchObject({ correct: 2, total: 4, accuracy: 0.5, extra: 2 });
    expect(s.items[2]).toEqual({ n: 3, expected: 'Apple.', got: null, ok: false });
  });
  it('items without n are matched by position', () => {
    expect(scoreRun([{ n: 1, answer: '5' }], [{ question: 'q', student_answer: '5' }]).accuracy).toBe(1);
  });
  it('an empty truth scores 0 of 0 with accuracy 0', () => {
    expect(scoreRun([], [])).toMatchObject({ correct: 0, total: 0, accuracy: 0 });
  });
});

describe('aggregate (model × effort over fixture runs)', () => {
  const row = (model: string, effort: string, accuracy: number | null, latencyMs: number, cost: number, ok = true) =>
    ({ provider: 'p', model, effort, accuracy, latencyMs, cost, currency: 'USD', ok });
  it('averages accuracy, latency and cost per model × effort; failed runs count as accuracy 0', () => {
    const out = aggregate([
      row('qwen3.8-flash', 'low', 1, 20000, 0.001), row('qwen3.8-flash', 'low', 0.5, 10000, 0.003),
      row('deepseek-flash', 'off', null, 0, 0, false), row('deepseek-flash', 'off', 0.8, 4000, 0.002),
    ]);
    expect(out).toEqual([
      { model: 'deepseek-flash', effort: 'off', runs: 2, failed: 1, accuracy: 0.4, latencyMs: 4000, cost: 0.001, currency: 'USD' },
      { model: 'qwen3.8-flash', effort: 'low', runs: 2, failed: 0, accuracy: 0.75, latencyMs: 15000, cost: 0.002, currency: 'USD' },
    ]);
  });
});
