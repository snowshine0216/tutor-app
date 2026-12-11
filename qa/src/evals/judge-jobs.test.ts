import { describe, expect, it } from 'vitest';
import { fakeProvider } from '../../../backend/src/brain/fake';
import { replayJudge, runJudge } from './judge-jobs';
import type { LabelItem } from './labels';

const items: LabelItem[] = [
  { id: 'p01', kind: 'practice', source: 'a#1', show: 'L1 1+1=□' },
  { id: 'e01', kind: 'explain', source: 's01#1', show: '题目：7 + 6 =' },
];
const reply = '{"P1":{"ok":true},"P2":{"ok":true},"P3":{"ok":false,"why":"too easy"},"P4":{"ok":true},"E1":{"ok":true},"E2":{"ok":true},"E3":{"ok":true},"E4":{"ok":true}}';
const now = () => new Date('2026-12-12T03:00:00Z');

describe('runJudge: one judge call per item, each reply recorded', () => {
  it('gives every criterion of each item a verdict and records the calls', async () => {
    const r = await runJudge(items, () => fakeProvider([reply], 'qwen3.8-flash'), { effort: 'low', now, fx: 7.1 });
    expect(r.verdicts.map((v) => `${v.item} ${v.criterion} ${v.answer}`)).toEqual([
      'p01 P1 true', 'p01 P2 true', 'p01 P3 false', 'p01 P4 true', 'e01 E1 true', 'e01 E2 true', 'e01 E3 true', 'e01 E4 true',
    ]);
    expect(r.recorded.map((x) => x.item)).toEqual(['p01', 'e01']);
    expect(r.spentCny).toBeGreaterThan(0);
  });

  it('a failed call is no verdict for that item, and the run goes on', async () => {
    const r = await runJudge(items, () => fakeProvider([new Error('down')], 'qwen3.8-flash'), { effort: 'low', now, fx: 7.1 });
    expect(r.verdicts.every((v) => v.answer === null)).toBe(true);
    expect(r.errors).toEqual(['p01: down', 'e01: down']);
  });

  it('stops at the budget', async () => {
    const r = await runJudge(items, () => fakeProvider([reply], 'qwen3.8-flash'), { effort: 'low', now, fx: 7.1, budgetCny: 0.0000001 });
    expect(r.recorded).toHaveLength(1);
    expect(r.stopped).toMatch(/budget/);
  });

  it('a replay of the recorded replies gives the same verdicts', async () => {
    const r = await runJudge(items, () => fakeProvider([reply], 'qwen3.8-flash'), { effort: 'low', now, fx: 7.1 });
    expect(replayJudge(items, r.recorded)).toEqual(r.verdicts);
  });
});
