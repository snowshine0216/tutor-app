// CTX1: the resolver answers from the checked-in tree alone, before any diff exists.
import { describe, expect, it } from 'vitest';
import { loadWorld } from './load';
import { resolveContext } from './resolve';
import { renderBrief } from './render';
import { CHECKS } from './declarations';

const world = loadWorld();
const one = (path: string) => resolveContext({ targets: [path] }, world).targets[0];
const ids = (path: string) => one(path).subFeatures.map((s) => s.id);

describe('CTX1 clean-tree context for the staying targets', () => {
  it('Remember.tsx yields the review-receipt and notebook obligations, T105 G4 and its callers', () => {
    const t = one('web/src/reading/Remember.tsx');
    expect(ids('web/src/reading/Remember.tsx')).toEqual(expect.arrayContaining(['j11-review-receipt', 'j11-notebook']));
    expect(t.criteria.map((c) => c.spec + '#' + c.ref)).toContain('docs/SPEC-reading-worksheet-regressions.md#T105 G4');
    expect(t.checks.find((c) => c.id === 'reading.receipt.source')?.status).toBe('proposed');
    expect(t.callers).toContain('web/src/reading/ReadParts.tsx');
    expect(t.corrections.map((c) => c.id)).toContain('R150');
    expect(t.corrections.find((c) => c.id === 'R150')?.cite).toMatch(/^[\w./-]+\.tsx?:\d+ R150\.\d+$/);
    expect(t.checks.find((c) => c.id === 'reading.receipt.source')?.counterexample).toMatch(/failed save must never show success/);
    expect(t.controls.map((c) => c.path)).toEqual(expect.arrayContaining(['web/src/reading/receipts.test.ts', 'qa/e2e/journeys/j11-reading.spec.ts']));
    expect(t.commands).toContain('npm test -w web -- src/reading/receipts.test.ts');
    expect(t.commands.some((c) => c.includes('j11-reading'))).toBe(true);
  });

  it('backend/src/memory/question.ts yields the dashboard, selection and deletion journeys and figure.history', () => {
    const p = 'backend/src/memory/question.ts';
    expect(ids(p)).toEqual(expect.arrayContaining(['j9-dashboard', 'j12-select', 'j14-single', 'j14-bulk', 'j11-review-receipt']));
    expect(one(p).checks.map((c) => c.id)).toContain('figure.history');
    expect(one(p).callers).toEqual(expect.arrayContaining(['backend/src/memory/summary.ts', 'backend/src/memory/reading.ts']));
    expect(one(p).checks.find((c) => c.id === 'figure.history')?.counterexample).toMatch(/same text must stay distinct/);
  });
});

describe('CTX1 negative controls', () => {
  it('an unrelated worksheet print module receives no J11 reading obligation and falls back to the full suite', () => {
    const t = one('web/src/practice/PrintSheet.tsx');
    expect(t.subFeatures.filter((s) => s.id.startsWith('j11'))).toEqual([]);
    expect(t.checks).toEqual([]);
    expect(t.status).toBe('unmapped');
  });

  it('an unmapped new file surfaces the unmapped gap and the full-suite fallback', () => {
    const brief = resolveContext({ targets: ['web/src/reading/BrandNew.tsx'] }, world);
    expect(brief.fullSuite).toBe(true);
    expect(brief.gaps.join('\n')).toMatch(/unmapped.*full suite/);
    expect(brief.targets[0].subFeatures).toEqual([]);
  });

  it('a vague hint with no target returns a small candidate set instead of one guess', () => {
    const brief = resolveContext({ targets: [], hints: ['下一题'] }, world);
    expect(brief.candidates.length).toBeGreaterThan(1);
    expect(brief.candidates.length).toBeLessThanOrEqual(5);
    expect(brief.candidates.map((c) => c.id)).toContain('j11-questions');
  });

  it('a hint that names one sub-feature ID is a unique candidate', () => {
    expect(resolveContext({ targets: [], hints: ['j14-bulk'] }, world).candidates.map((c) => c.id)).toEqual(['j14-bulk']);
  });
});

describe('CTX1 declarations and rendering', () => {
  it('declares exactly the five proposed pilot checks with counterexamples', () => {
    expect(CHECKS.filter((c) => c.status === 'proposed').map((c) => c.id).sort()).toEqual(
      ['figure.attach', 'figure.display', 'figure.extract', 'figure.history', 'reading.receipt.source']);
    expect(CHECKS.every((c) => c.counterexample.length > 10)).toBe(true);
  });

  it('every declared sub-feature ID and path exists in the checked-in tree', () => {
    expect(resolveContext({ targets: [] }, world).gaps).toEqual([]);
    expect(world.declarationProblems).toEqual([]);
  });

  it('is deterministic, bounded and cites each rule by path and ID', () => {
    const input = { targets: ['web/src/reading/Remember.tsx'] };
    const a = renderBrief(resolveContext(input, world));
    expect(renderBrief(resolveContext(input, world))).toBe(a);
    expect(a.split('\n').length).toBeLessThanOrEqual(70);
    expect(a).toMatch(/j11-review-receipt .*features\/j11-reading\.md/);
    expect(a).toMatch(/reading\.receipt\.source \(proposed\)/);
  });
});
