import { describe, expect, it } from 'vitest';
import { agreement } from './judge';
import { judgeMarkdown } from './judge-report';

describe('judgeMarkdown', () => {
  it('shows the judge\'s yes rate and its agreement per criterion, overall, and each disagreement', () => {
    const verdicts = [{ item: 'p01', criterion: 'P1', answer: true, why: 'short' }, { item: 'p02', criterion: 'P1', answer: false, why: 'long words' }];
    const labels = [{ item: 'p01', criterion: 'P1', answer: true }, { item: 'p02', criterion: 'P1', answer: true }];
    const md = judgeMarkdown({ mode: 'replay', sha: 'abc', at: 't', judge: 'qwen3.8-flash', spentCny: 0, verdicts, agreement: agreement(labels, verdicts), notes: [] });
    expect(md).toMatch(/\| P1 \| .* \| 50\.0% \(1\/2\) \| 50\.0% \(1\/2\) \|/);
    expect(md).toMatch(/\| P2 \| .* \| —% \(0\/0\) \| no labels yet \|/);
    expect(md).toMatch(/Not usable as a gate: /);
    expect(md).toMatch(/A judge that always says yes would agree 100\.0% \(2\/2\)/);
    expect(md).toMatch(/Kappa \(agreement beyond chance\): —/);
    expect(md).toMatch(/Parent noes the judge also caught: 0 of 0/);
    expect(md).toMatch(/- p02 P1: parent yes, judge no \(long words\)/);
  });
});
