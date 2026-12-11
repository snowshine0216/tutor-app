import { describe, expect, it } from 'vitest';
import { baselinesFrom, baselineFile, compareRun, noiseOf, type EvalFile } from './baseline';
import { metrics, type CaseRun, type EvalTruth } from './metrics';
import type { Gates } from './compare';

const SET: EvalTruth[] = [{ case: 'a', skipped: [], items: [{ n: 1, answer: '1' }, { n: 2, answer: '2' }] }];
const run = (repeat: number, second: string, model = 'qwen3.8-flash'): CaseRun => ({
  case: 'a', model, effort: 'low', repeat, ok: true, latencyMs: 1000, cost: 0.01, currency: 'CNY',
  items: [{ n: 1, student_answer: '1', read_confidence: 0.9 }, { n: 2, student_answer: second, read_confidence: 0.9 }],
});
const RUNS = [run(0, '2'), run(1, '7'), run(2, '2')];
const GATES: Gates = { accuracyDrop: 0.03, silentMisreadRise: 0, guessedSkipped: 0, confirmRateRise: 0.1 };
const file = (over: Partial<EvalFile> = {}): EvalFile => ({
  suite: 'grading', set: 'synthetic', mode: 'live', sha: 'abc', dirty: false, at: '2026-12-11T00:00:00Z', spentCny: 0.3,
  metrics: metrics(SET, RUNS), noise: noiseOf(SET, RUNS), runs: RUNS, notes: [], ...over,
});

describe('noiseOf: how much a model × effort moves between repeats (the noise band for the accuracy gate)', () => {
  it('is the spread of per-repeat accuracy and silent misread rate', () => {
    expect(noiseOf(SET, RUNS)).toEqual([{ model: 'qwen3.8-flash', effort: 'low', repeats: 3, accuracyRange: 0.5, silentMisreadRange: 0.5 }]);
  });

  it('has no band with a single repeat', () => {
    expect(noiseOf(SET, [run(0, '2')])[0]).toMatchObject({ repeats: 1, accuracyRange: null, silentMisreadRange: null });
  });
});

describe('baselinesFrom: one baseline per model × effort, from a live run on a clean tree', () => {
  it('keeps the metrics and the noise band, named <suite>-<set>-<model>-<effort>.json', () => {
    const [b] = baselinesFrom(file());
    expect(baselineFile(b)).toBe('grading-synthetic-qwen3.8-flash-low.json');
    expect(b).toMatchObject({ suite: 'grading', set: 'synthetic', sha: 'abc', metrics: { accuracy: 5 / 6 }, noise: { accuracyRange: 0.5 } });
    expect(b).not.toHaveProperty('runs'); // the real set's readings are her answers: a baseline holds totals only
  });

  it('refuses a replay (it measured no model) and a dirty tree', () => {
    expect(() => baselinesFrom(file({ mode: 'replay' }))).toThrow(/live run/);
    expect(() => baselinesFrom(file({ dirty: true }))).toThrow(/clean tree/);
  });
});

describe('compareRun: a run against the committed baselines of its own set', () => {
  it('passes the run the baseline came from', () => {
    expect(compareRun(file(), baselinesFrom(file()), GATES).ok).toBe(true);
  });

  it('fails a run with one more silent misread (R7)', () => {
    const worse = [run(0, '2'), run(1, '7'), run(2, '7')];
    const r = compareRun(file({ mode: 'replay', metrics: metrics(SET, worse) }), baselinesFrom(file()), GATES);
    expect(r.ok).toBe(false);
    expect(r.failures.join('\n')).toMatch(/silent misreads rose/);
  });

  it('ignores the baselines of the other set', () => {
    const real = baselinesFrom(file()).map((b) => ({ ...b, set: 'real' }));
    expect(compareRun(file(), real, GATES).failures.join('\n')).toMatch(/no baseline/);
  });
});
