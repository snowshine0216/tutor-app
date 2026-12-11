import { describe, it, expect } from 'vitest';
import { toggleChoice, itemRows, fmtCost, fmtSec, sameChoice, truthFromColumn, setAnswer, fmtPct } from './view';

describe('toggleChoice', () => {
  it('adds a missing choice and removes a present one, without mutating', () => {
    const start = [{ provider: 'deepseek', effort: 'low' }] as const;
    const added = toggleChoice(start, { provider: 'qwen', effort: 'off' });
    expect(added).toEqual([{ provider: 'deepseek', effort: 'low' }, { provider: 'qwen', effort: 'off' }]);
    expect(toggleChoice(added, { provider: 'deepseek', effort: 'low' })).toEqual([{ provider: 'qwen', effort: 'off' }]);
    expect(start).toHaveLength(1);
  });
  it('sameChoice compares provider and effort', () => {
    expect(sameChoice({ provider: 'qwen', effort: 'low' }, { provider: 'qwen', effort: 'low' })).toBe(true);
    expect(sameChoice({ provider: 'qwen', effort: 'low' }, { provider: 'qwen', effort: 'off' })).toBe(false);
  });
});

describe('itemRows lines up items by number across columns', () => {
  it('fills gaps with null and numbers by position when n is missing; failed columns are all null', () => {
    const a = { ok: true, items: [{ n: 1, question: 'a' }, { n: 2, question: 'b' }] };
    const b = { ok: true, items: [{ question: 'a2' }] };
    const c = { ok: false };
    const rows = itemRows([a, b, c] as never);
    expect(rows.map((r) => r.n)).toEqual([1, 2]);
    expect(rows[0].cells.map((x) => x?.question ?? null)).toEqual(['a', 'a2', null]);
    expect(rows[1].cells.map((x) => x?.question ?? null)).toEqual(['b', null, null]);
  });
});

describe('T51b: itemRows gives each step of a word problem its own row', () => {
  it('lines up the 算式 rows and the 答 rows of two models, named by step', () => {
    const step = (part: string, a: string) => ({ n: 1, part, question: 'q', student_answer: a });
    const rows = itemRows([{ ok: true, items: [step('算式', '15-6=9'), step('答', '9')] }, { ok: true, items: [step('算式', '15-6=9'), step('答', '8')] }] as never);
    expect(rows.map((r) => [r.key, r.n, r.part])).toEqual([['1', 1, '算式'], ['1.2', 1, '答']]);
    expect(rows[1].cells.map((c) => c?.student_answer)).toEqual(['9', '8']);
  });
});

describe('formatting', () => {
  it('shows USD costs in both currencies', () => expect(fmtCost(0.0014, 'USD', 7.1)).toBe('$0.00140 · ¥0.0099'));
  it('shows CNY costs in both currencies', () => expect(fmtCost(0.71, 'CNY', 7.1)).toBe('¥0.7100 · $0.10000'));
  it('seconds with one decimal', () => expect(fmtSec(4234)).toBe('4.2 s'));
});

describe('ground truth editing', () => {
  const col = { ok: true, items: [{ n: 1, question: '8+5=', student_answer: '12' }, { question: '9○6+4', student_answer: '>' }] };
  it('truthFromColumn pre-fills from a model reading, numbering by position when n is absent', () => {
    expect(truthFromColumn(col as never)).toEqual([{ n: 1, question: '8+5=', answer: '12' }, { n: 2, question: '9○6+4', answer: '>' }]);
  });
  it('truthFromColumn of a failed column is empty', () => expect(truthFromColumn({ ok: false } as never)).toEqual([]));
  it('setAnswer replaces one answer without mutating', () => {
    const t = [{ n: 1, answer: '12' }, { n: 2, answer: '>' }];
    expect(setAnswer(t, 1, '<')).toEqual([{ n: 1, answer: '12' }, { n: 2, answer: '<' }]);
    expect(t[1].answer).toBe('>');
  });
  it('T51b: editing one step of a word problem leaves the other step alone', () => {
    const t = [{ n: 1, part: '算式', answer: '15-6=9' }, { n: 1, part: '答', answer: '8' }];
    expect(setAnswer(t, 1, '9')).toEqual([{ n: 1, part: '算式', answer: '15-6=9' }, { n: 1, part: '答', answer: '9' }]);
  });
  it('T51b: truthFromColumn keeps each step\'s name, so the label is matched by step', () => {
    const steps = { ok: true, items: [{ n: 1, part: '算式', question: 'q', student_answer: '15-6=9' }, { n: 1, part: '答', question: 'q', student_answer: '9' }] };
    expect(truthFromColumn(steps as never).map((t) => t.part)).toEqual(['算式', '答']);
  });
  it('fmtPct rounds to whole percent', () => expect(fmtPct(0.666)).toBe('67%'));
});
