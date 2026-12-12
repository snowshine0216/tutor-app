import { describe, expect, it } from 'vitest';
import { practiceMarkdown, summarize, type CheckedRun } from './practice-report';

const run = (id: string, kind: 'practice' | 'explain', checks: string[], model = 'deepseek-flash'): CheckedRun =>
  ({ id, kind, model, effort: 'low', findings: checks.map((check) => ({ check, detail: `${id} ${check}` })) });

describe('summarize: clean runs and findings per kind × model', () => {
  it('counts runs, clean runs and each check', () => {
    const s = summarize([run('a', 'practice', []), run('b', 'practice', ['hint-answer', 'hint-answer', 'range']), run('c', 'explain', ['long-sentence'])]);
    expect(s).toEqual([
      { kind: 'practice', model: 'deepseek-flash', effort: 'low', runs: 2, clean: 1, byCheck: { 'hint-answer': 2, range: 1 } },
      { kind: 'explain', model: 'deepseek-flash', effort: 'low', runs: 1, clean: 0, byCheck: { 'long-sentence': 1 } },
    ]);
  });
});

describe('practiceMarkdown', () => {
  it('has a table row per kind × model and lists every finding under its run', () => {
    const runs = [run('a', 'practice', []), run('b', 'practice', ['range'])];
    const md = practiceMarkdown({ set: 'synthetic', mode: 'replay', sha: 'abc1234', at: '2026-12-11T00:00:00Z', spentCny: 0, runs, notes: ['n1'] });
    expect(md).toMatch(/\| practice \| deepseek-flash \| low \| 2 \| 50\.0% \(1\/2\) \| range 1 \|/);
    expect(md).toMatch(/- b: b range/);
    expect(md).toMatch(/- n1/);
  });

  it('P3 review #14: the real set\'s findings quote her homework, so the report keeps the table only', () => {
    const runs = [run('a', 'practice', []), run('b', 'practice', ['range'])];
    const md = practiceMarkdown({ set: 'real', mode: 'replay', sha: 'abc1234', at: '2026-12-11T00:00:00Z', spentCny: 0, runs, notes: [] });
    expect(md).toMatch(/range 1/);
    expect(md).not.toMatch(/- b: b range/);
    expect(md).toMatch(/findings quote her homework: they stay in eval\.json/);
  });
});
