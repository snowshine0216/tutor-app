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
    expect(s.items[3]).toEqual({ key: '4', n: 4, expected: '>', got: '<', ok: false, at: 3 });
  });
  it('item count mismatch: missing items count wrong, extra items are counted separately', () => {
    const s = scoreRun(truth, [read(1, '12'), read(2, '13'), read(9, 'x'), read(10, 'y')]);
    expect(s).toMatchObject({ correct: 2, total: 4, accuracy: 0.5, extra: 2 });
    expect(s.items[2]).toEqual({ key: '3', n: 3, expected: 'Apple.', got: null, ok: false, at: null });
  });
  it('v0.6.1 (R63): the two blanks of one number listed in the other order are each scored against their own', { meta: { guards: ['R63.5'] } }, () => {
    const label = [{ n: 4, answer: '9 10 11' }, { n: 4, answer: '3' }];
    const s = scoreRun(label, [{ n: 4, question: 'a', student_answer: '3' }, { n: 4, question: 'b', student_answer: '9,10,11' }]);
    expect(s).toMatchObject({ correct: 2, extra: 0 });
  });
  it('items without n are matched by position', () => {
    expect(scoreRun([{ n: 1, answer: '5' }], [{ question: 'q', student_answer: '5' }]).accuracy).toBe(1);
  });
  it('T51b: the two steps of a word problem are scored apart (算式 against 算式, 答 against 答), not both against the last', { meta: { guards: ['R29.3'] } }, () => {
    const steps = [{ n: 1, question: 'q', part: '算式', student_answer: '15-6=9' }, { n: 1, question: 'q', part: '答', student_answer: '8' }];
    const older = scoreRun([{ n: 1, answer: '15-6=9' }, { n: 1, answer: '9' }], steps); // a label saved before parts were kept
    expect(older.items.map((i) => [i.key, i.got, i.ok])).toEqual([['1', '15-6=9', true], ['1.2', '8', false]]);
    const named = scoreRun([{ n: 1, part: '答', answer: '9' }, { n: 1, part: '算式', answer: '15-6=9' }], steps);
    expect(named.items.map((i) => [i.part, i.got, i.ok])).toEqual([['答', '8', false], ['算式', '15-6=9', true]]);
    expect(named).toMatchObject({ correct: 1, total: 2, extra: 0 });
  });
  it('T57 (X3-7, C3-5): each score names the reading it was paired with (at: its index), so the Lab shows it on that row', () => {
    const steps = [{ n: 1, question: 'q', part: '答', student_answer: '8' }, { n: 1, question: 'q', part: '算式', student_answer: '15-6=9' }];
    expect(scoreRun([{ n: 1, part: '算式', answer: '15-6=9' }, { n: 1, part: '答', answer: '9' }], steps).items.map((i) => i.at)).toEqual([1, 0]);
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
