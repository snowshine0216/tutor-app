import { describe, expect, it } from 'vitest';
import { agreement, judgeFamily, judgePrompt, parseJudge, AGREEMENT_GATE, KAPPA_GATE, MIN_CELLS } from './judge';
import type { LabelItem } from './labels';

const P: LabelItem = { id: 'p01', kind: 'practice', source: '找规律#1', show: '技能：找规律\nL1  1、2、3、□\n    答案 4' };

describe('judgePrompt', () => {
  it('shows the item and asks each criterion of its kind as yes / no JSON', () => {
    const p = judgePrompt(P);
    expect(p).toContain('1、2、3、□');
    ['P1', 'P2', 'P3', 'P4'].forEach((id) => expect(p).toContain(`"${id}"`));
    expect(p).not.toContain('"E1"');
    expect(p).toMatch(/Return ONLY JSON/);
  });

  it('T53d: E3 asks whether crossing ten goes through 10 (凑十法 / 破十法), not counting one by one', () => {
    const p = judgePrompt({ id: 'e01', kind: 'explain', source: 's01#1', show: '题目：10 ○ 5 + 6' });
    expect(p).toMatch(/E3: .*make-ten.*凑十法.*破十法.*not counting one by one/);
  });
});

describe('parseJudge', () => {
  it('reads each criterion as true / false with a reason', () => {
    const raw = 'ok {"P1":{"ok":true,"why":"short"},"P2":{"ok":"false","why":"not patterns"},"P3":{"ok":true},"P4":{"ok":true}}';
    expect(parseJudge(P, raw)).toEqual([
      { item: 'p01', criterion: 'P1', answer: true, why: 'short' }, { item: 'p01', criterion: 'P2', answer: false, why: 'not patterns' },
      { item: 'p01', criterion: 'P3', answer: true, why: '' }, { item: 'p01', criterion: 'P4', answer: true, why: '' },
    ]);
  });

  it('a criterion the judge skipped is no verdict, not a pass', () => {
    expect(parseJudge(P, '{"P1":{"ok":true}}').map((v) => v.answer)).toEqual([true, null, null, null]);
    expect(parseJudge(P, 'no json').map((v) => v.answer)).toEqual([null, null, null, null]);
  });
});

describe('judgeFamily: the judge comes from the other model family (docs/SPEC-qa.md Rule 3.5)', () => {
  it('DeepSeek is judged by Qwen and Qwen by DeepSeek', () => {
    expect(judgeFamily('deepseek')).toBe('qwen');
    expect(judgeFamily('qwen')).toBe('deepseek');
  });
});

describe('agreement: the judge against the parent\'s labels', () => {
  const label = (item: string, criterion: string, answer: boolean | null) => ({ item, criterion, answer });
  const verdict = (item: string, criterion: string, answer: boolean | null) => ({ item, criterion, answer, why: '' });

  it('counts the cells both answered, per criterion and overall', () => {
    const a = agreement(
      [label('p01', 'P1', true), label('p02', 'P1', false), label('p01', 'P2', true), label('p02', 'P2', null)],
      [verdict('p01', 'P1', true), verdict('p02', 'P1', true), verdict('p01', 'P2', true), verdict('p02', 'P2', false)],
    );
    expect(a.overall).toEqual({ agree: 2, total: 3, rate: 2 / 3 });
    expect(a.byCriterion).toEqual({ P1: { agree: 1, total: 2, rate: 0.5 }, P2: { agree: 1, total: 1, rate: 1 } });
    expect(a.disagreements).toEqual([{ item: 'p02', criterion: 'P1', parent: false, judge: true, why: '' }]);
  });

  // Parent and judge over n cells: the parent says no on the first `noes`; the judge differs on the cells listed in `flip`.
  const cells = (n: number, noes: number, flip: readonly number[]) => agreement(
    Array.from({ length: n }, (_, k) => label(`p${k}`, 'P1', k >= noes)),
    Array.from({ length: n }, (_, k) => verdict(`p${k}`, 'P1', flip.includes(k) ? k < noes : k >= noes)),
  );

  it(`may gate only with at least ${MIN_CELLS} labelled cells, ${AGREEMENT_GATE * 100}% agreement, kappa ≥ ${KAPPA_GATE} and half the parent's noes caught`, () => {
    expect(cells(20, 10, [0, 1, 10, 11]).usable).toBe(true);
    expect(cells(20, 10, [0, 1, 2, 10, 11]).usable).toBe(false);
    expect(cells(10, 5, []).usable).toBe(false);
  });

  it('T53b (R31): a judge that says yes to everything is not a gate, even at 90% agreement', { meta: { guards: ['R31.1'] } }, () => {
    const a = cells(20, 2, [0, 1]);
    expect(a.overall.rate).toBe(0.9);
    expect(a.alwaysYes).toBe(0.9);
    expect(a.kappa).toBe(0);
    expect(a.noesCaught).toEqual({ caught: 0, total: 2 });
    expect(a.usable).toBe(false);
    expect(a.blockers).toEqual([`kappa 0.00 < ${KAPPA_GATE}`, 'caught 0 of 2 parent noes (needs half)']);
  });

  it('P3 review #3: a judge that skips the parent\'s hard noes cannot gate (a skipped cell is not caught, and coverage must be full)', { meta: { guards: ['R35.1'] } }, () => {
    const labels = Array.from({ length: 40 }, (_, k) => label(`p${k}`, 'P1', k >= 5));
    const verdicts = Array.from({ length: 40 }, (_, k) => verdict(`p${k}`, 'P1', k === 0 ? false : k < 5 ? null : true));
    const a = agreement(labels, verdicts);
    expect(a.noesCaught).toEqual({ caught: 1, total: 5 });
    expect(a.usable).toBe(false);
    expect(a.blockers).toEqual(['the judge answered 36 of 40 labelled cells', 'caught 1 of 5 parent noes (needs half)']);
  });

  it('a parent who said no to nothing leaves no kappa and no gate', () => {
    const a = cells(20, 0, []);
    expect(a.kappa).toBeNull();
    expect(a.usable).toBe(false);
  });

  it('kappa corrects agreement for chance', () => {
    expect(cells(20, 10, [0, 1, 10, 11]).kappa).toBeCloseTo(0.6);
    expect(cells(20, 10, [0, 1, 2, 3, 4, 10, 11, 12, 13, 14]).kappa).toBeCloseTo(0);
  });
});
