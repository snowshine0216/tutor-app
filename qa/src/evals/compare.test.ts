import { describe, expect, it } from 'vitest';
import { compare, type Gates } from './compare';
import { metrics, type CaseRun, type Metrics } from './metrics';
import type { Truth } from './truth';

// Test gates only: the real thresholds live in qa/src/evals/gates.ts, which only the parent commits (S4).
const GATES: Gates = { accuracyDrop: 0.03, silentMisreadRise: 0, guessedSkipped: 0, confirmRateRise: 0.1 };

const SET: Truth[] = [{
  case: 's03', subject: 'math', image: 's03.png', title: '比大小', tags: ['compare', 'misread-trap'], skipped: [6],
  items: [1, 2, 3, 4, 5].map((n) => ({ n, question: `q${n}`, answer: n === 2 ? '>' : '<', mark: 'right' as const })),
}];
const reads = (two: string, conf = 0.9) => [1, 2, 3, 4, 5].map((n) => ({ n, student_answer: n === 2 ? two : '<', read_confidence: n === 2 ? conf : 0.9 }));
const run = (items: CaseRun['items'], repeat = 1): CaseRun =>
  ({ case: 's03', model: 'deepseek', effort: 'low', repeat, ok: true, latencyMs: 900, cost: 0.001, currency: 'CNY', items });
const BASE = metrics(SET, [run(reads('>'), 1), run(reads('>'), 2), run(reads('>'), 3)]);
const row = (over: Partial<Metrics>): Metrics[] => [{ ...BASE[0], ...over }];

describe('compare: a new eval run against the committed baseline', () => {
  it('passes when nothing got worse', () => {
    expect(compare(BASE, BASE, GATES)).toEqual({ ok: true, failures: [], warnings: [] });
  });

  it('R7: a doctored replay with one extra silent misread (">" read as "<" at 0.85) fails', { meta: { guards: ['R7.2'] } }, () => {
    const doctored = metrics(SET, [run(reads('>'), 1), run(reads('<', 0.85), 2), run(reads('>'), 3)]);
    const r = compare(doctored, BASE, GATES);
    expect(r.ok).toBe(false);
    expect(r.failures).toContainEqual(expect.stringMatching(/deepseek\/low: silent misreads rose from 0\.0% to 6\.7%/));
  });

  it('the same misread at low confidence is asked about, so it is no silent misread (accuracy still counts it)', () => {
    const asked = metrics(SET, [run(reads('>'), 1), run(reads('<', 0.6), 2), run(reads('>'), 3)]);
    expect(compare(asked, BASE, GATES).failures).toEqual([expect.stringMatching(/accuracy fell .* more than 3\.0 points/)]);
  });

  it('accuracy may move within the noise band, not beyond it', () => {
    expect(compare(row({ accuracy: BASE[0].accuracy - 0.02 }), BASE, GATES).ok).toBe(true);
    expect(compare(row({ accuracy: BASE[0].accuracy - 0.04 }), BASE, GATES).failures).toEqual([expect.stringMatching(/accuracy fell from 100\.0% to 96\.0%/)]);
  });

  it('P3 review #10: a drop of exactly the gate passes (only more than it fails; no floating-point slip)', () => {
    const base = row({ accuracy: 0.9 });
    expect(compare(row({ accuracy: 0.87 }), base, GATES).ok).toBe(true);
    expect(compare(row({ accuracy: 0.869 }), base, GATES).ok).toBe(false);
    expect(compare(row({ silentMisreadRate: 0.1 }), row({ silentMisreadRate: 0.1 }), { ...GATES, silentMisreadRise: 0.03 }).ok).toBe(true);
    expect(compare(row({ silentMisreadRate: 0.13 }), row({ silentMisreadRate: 0.1 }), { ...GATES, silentMisreadRise: 0.03 }).ok).toBe(true);
  });

  it('T52d: silent wrong marks may not rise beyond the parent\'s gate (a right answer shown as ✗)', { meta: { guards: ['R36.2'] } }, () => {
    const g = { ...GATES, silentWrongMarkRise: 0 };
    const r = compare(row({ silentWrongMarkRate: 0.1 }), row({ silentWrongMarkRate: 0 }), g);
    expect(r.failures).toEqual([expect.stringMatching(/silent wrong marks rose from 0\.0% to 10\.0%/)]);
  });

  it('T52d: with no gate set yet, or a baseline from before marks were measured, a change only warns', () => {
    expect(compare(row({ silentWrongMarkRate: 0.1 }), row({ silentWrongMarkRate: 0 }), GATES)).toMatchObject({ ok: true, warnings: [expect.stringMatching(/silent wrong marks rose .*no gate set/)] });
    const old = row({ silentWrongMarkRate: undefined as unknown as null });
    expect(compare(row({ silentWrongMarkRate: 0.1 }), old, { ...GATES, silentWrongMarkRise: 0 })).toMatchObject({ ok: true, warnings: [expect.stringMatching(/baseline has no marks/)] });
  });

  it('T57 (C3-1, X3-4): a run that measured no marks against a marked baseline fails the gate, and warns with none set', () => {
    const r = compare(row({ silentWrongMarkRate: null }), row({ silentWrongMarkRate: 0 }), { ...GATES, silentWrongMarkRise: 0 });
    expect(r.failures).toEqual([expect.stringMatching(/measured no marks/)]);
    expect(compare(row({ silentWrongMarkRate: null }), row({ silentWrongMarkRate: 0 }), GATES)).toMatchObject({ ok: true, warnings: [expect.stringMatching(/measured no marks/)] });
    expect(compare(row({ silentWrongMarkRate: null }), row({ silentWrongMarkRate: null }), { ...GATES, silentWrongMarkRise: 0 }).ok).toBe(true);
  });

  it('T52d (P3 review #8): failed calls may not rise beyond the gate', () => {
    const r = compare(row({ failed: 1, runs: 10 }), row({ failed: 0, runs: 10 }), { ...GATES, failedRise: 0 });
    expect(r.failures).toEqual([expect.stringMatching(/failed calls rose from 0\.0% to 10\.0%/)]);
    expect(compare(row({ failed: 1, runs: 10 }), row({ failed: 0, runs: 10 }), GATES).warnings).toEqual([expect.stringMatching(/failed calls rose .*no gate set/)]);
  });

  it('R6: a guessed cut-off question fails whatever the baseline did', { meta: { guards: ['R6.3'] } }, () => {
    expect(compare(row({ guessedSkipped: 1 }), row({ guessedSkipped: 1 }), GATES).failures).toEqual([expect.stringMatching(/guessed 1 cut-off question/)]);
  });

  it('more "对吗？" prompts only warn', () => {
    const r = compare(row({ confirmRate: BASE[0].confirmRate + 0.2 }), BASE, GATES);
    expect(r).toMatchObject({ ok: true, failures: [] });
    expect(r.warnings).toEqual([expect.stringMatching(/confirm rate rose/)]);
  });

  it('a model × effort with no baseline cannot pass', () => {
    expect(compare(row({ effort: 'high' }), BASE, GATES).failures).toEqual(['deepseek/high: no baseline to compare with; record one first (T52)']);
  });
});
