import { describe, expect, it } from 'vitest';
import { type Baseline, baselinesFrom, baselineFile, compareRun, marksForAll, noiseOf, withMarks, type EvalFile } from './baseline';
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
    expect(noiseOf(SET, RUNS)).toEqual([{ model: 'qwen3.8-flash', effort: 'low', repeats: 3, accuracyRange: 0.5, silentMisreadRange: 0.5, silentWrongMarkRange: null }]); // no marks in these readings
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

// A baseline whose repeats moved by `acc` (accuracy) and `sm` (silent misread rate); 0 is a model that never varied.
const banded = (acc: number | null, sm: number | null) =>
  baselinesFrom(file()).map((b) => ({ ...b, noise: b.noise && { ...b.noise, accuracyRange: acc, silentMisreadRange: sm } }));
const WORSE = file({ mode: 'replay', metrics: metrics(SET, [run(0, '7'), run(1, '7'), run(2, '2')]) }); // accuracy 5/6 → 4/6, silent misreads 1/6 → 2/6

describe('compareRun: a run against the committed baselines of its own set', () => {
  it('passes the run the baseline came from', () => {
    expect(compareRun(file(), baselinesFrom(file()), GATES).ok).toBe(true);
  });

  it('fails a run with one more silent misread (R7)', { meta: { guards: ['R7.3'] } }, () => {
    const worse = [run(0, '2'), run(1, '7'), run(2, '7')];
    const r = compareRun(file({ mode: 'replay', metrics: metrics(SET, worse) }), banded(0, 0), GATES);
    expect(r.ok).toBe(false);
    expect(r.failures.join('\n')).toMatch(/silent misreads rose/);
  });

  it('P3 review #9: a baseline of the set that the run left out fails (no vacuous pass)', () => {
    const r = compareRun(file({ metrics: [] }), baselinesFrom(file()), GATES);
    expect(r.ok).toBe(false);
    expect(r.failures.join('\n')).toMatch(/qwen3.8-flash\/low: the run has no result for this baseline/);
  });

  it('T57 (X3-3): a run that covers fewer cases per repeat than its baseline fails, whatever its rates', () => {
    const TWO: EvalTruth[] = [...SET, { case: 'b', skipped: [], items: [{ n: 1, answer: '3' }] }];
    const both = (repeat: number): CaseRun[] => [run(repeat, '2'), { ...run(repeat, '2'), case: 'b', items: [{ n: 1, student_answer: '3', read_confidence: 0.9 }] }];
    const full = file({ metrics: metrics(TWO, [...both(0), ...both(1)]), noise: noiseOf(TWO, [...both(0), ...both(1)]) });
    const cut = file({ mode: 'replay', metrics: metrics(TWO, [run(0, '2'), run(1, '2')]), noise: noiseOf(TWO, [run(0, '2'), run(1, '2')]) });
    expect(compareRun(cut, baselinesFrom(full), GATES).failures).toEqual([expect.stringMatching(/qwen3.8-flash\/low: the run covers 1 call\(s\) and 2 blank\(s\) per repeat, the baseline 2 and 3/)]);
    const fewerRepeats = file({ metrics: metrics(TWO, both(0)), noise: noiseOf(TWO, both(0)) });
    expect(compareRun(fewerRepeats, baselinesFrom(full), GATES).ok).toBe(true);
  });

  it('T57 (X3-3): an empty run fails, even with no baseline for its set', () => {
    expect(compareRun(file({ metrics: [], noise: [] }), [], GATES).failures).toEqual(['the run has no results to compare']);
  });

  it('ignores the baselines of the other set', () => {
    const real = baselinesFrom(file()).map((b) => ({ ...b, set: 'real' }));
    expect(compareRun(file(), real, GATES).failures.join('\n')).toMatch(/no baseline/);
  });
});

describe('compareRun: the gate is the wider of the parent gate and the baseline noise band (T52, parent 2026-12-11)', () => {
  it('P3 review #2: a live run widens by the band ÷ √repeats, since it is compared as the average of its repeats', () => {
    const live = { ...WORSE, mode: 'live' }; // 3 repeats: a fall of 16.7 points passes a band of 30 (17.3 after ÷ √3), not 20 (11.5)
    expect(compareRun(live, banded(0.3, 0.3), GATES).ok).toBe(true);
    const r = compareRun(live, banded(0.2, 0.2), GATES);
    expect(r.failures.join('\n')).toMatch(/accuracy fell/);
    expect(r.failures.join('\n')).toMatch(/silent misreads rose/);
  });

  it('P3 review #2: a replay is not widened at all (nothing in it is random; a change is our code)', { meta: { guards: ['R34.1'] } }, () => {
    const r = compareRun(WORSE, banded(1, 1), GATES);
    expect(r.failures.join('\n')).toMatch(/accuracy fell/);
    expect(r.failures.join('\n')).toMatch(/silent misreads rose/);
  });

  it('T52: a baseline with no band (a single repeat) keeps the parent\'s gates', () => {
    expect(compareRun(WORSE, banded(null, null), GATES).ok).toBe(false);
  });

  it('T52 (R6): a guessed cut-off question fails whatever the noise band', { meta: { guards: ['R6.5', 'R57.2'] } }, () => {
    const guessed = file({ mode: 'replay', metrics: [{ ...metrics(SET, RUNS)[0], guessedSkipped: 1 }] });
    expect(compareRun(guessed, banded(1, 1), GATES).failures.join('\n')).toMatch(/guessed 1 cut-off/);
  });
});

describe('compareRun: a report-only set prints its comparison and never fails (the real set: 7 photos, 10–15 points of noise)', () => {
  it('T52: the failures of a report-only set become warnings', () => {
    const real = (f: EvalFile) => ({ ...f, set: 'real' });
    const base = banded(0, 0).map((b) => ({ ...b, set: 'real' }));
    const r = compareRun(real(WORSE), base, { ...GATES, reportOnlySets: ['real'] });
    expect(r.ok).toBe(true);
    expect(r.failures).toEqual([]);
    expect(r.warnings.join('\n')).toMatch(/report only \(real set\): .*accuracy fell/);
  });

  it('T52: a set that is not report-only still fails', () => {
    expect(compareRun(WORSE, banded(0, 0), { ...GATES, reportOnlySets: ['real'] }).ok).toBe(false);
  });
});

describe('T52d: marks added to a live baseline from a replay of its own replies (free; S4: the parent commits the result)', () => {
  const markedRun = (repeat: number, second: string, mark: 'right' | 'wrong'): CaseRun => {
    const r = run(repeat, second);
    return { ...r, items: r.items.map((it, k) => ({ ...it, mark: k === 1 ? mark : ('right' as const) })) };
  };
  const MARKED_SET: EvalTruth[] = [{ ...SET[0], items: SET[0].items.map((it) => ({ ...it, mark: 'right' as const })) }];
  const replayOf = (runs: CaseRun[]): EvalFile => file({ mode: 'replay', metrics: metrics(MARKED_SET, runs), noise: noiseOf(MARKED_SET, runs), runs });
  const OLD = baselinesFrom(file()).map((b) => ({ ...b, metrics: { ...b.metrics, marked: undefined, silentWrongMarkRate: undefined } }))[0] as unknown as Baseline;

  const LIVE = file();
  it('takes the mark metrics and their noise band from the replay, keeping the live sha and readings', () => {
    const b = withMarks(OLD, replayOf([markedRun(0, '2', 'right'), markedRun(1, '7', 'wrong'), markedRun(2, '2', 'right')]), LIVE);
    expect(b.sha).toBe('abc');
    expect(b.metrics).toMatchObject({ accuracy: 5 / 6, marked: 6, wrongMarks: 1, silentWrongMarks: 1, silentWrongMarkRate: 1 / 6 });
    expect(b.noise?.silentWrongMarkRange).toBeCloseTo(0.5);
  });

  it('refuses a replay that read differently (not this baseline\'s replies) or a live run', () => {
    expect(() => withMarks(OLD, replayOf([markedRun(0, '7', 'wrong'), markedRun(1, '7', 'wrong'), markedRun(2, '2', 'right')]), LIVE)).toThrow(/read differently/);
    expect(() => withMarks(OLD, { ...replayOf([markedRun(0, '2', 'right')]), mode: 'live' }, LIVE)).toThrow(/replay/);
  });

  it('T57 (X3-5, C3-6): refuses a replay whose totals match but whose readings moved between blanks or repeats', () => {
    // The misread moves from repeat 1 to repeat 0: every total is the same, the readings are not.
    const moved = replayOf([markedRun(0, '7', 'wrong'), markedRun(1, '2', 'right'), markedRun(2, '2', 'right')]);
    expect(moved.metrics[0]).toMatchObject({ runs: 3, correct: 5, silentMisreads: 1 });
    expect(() => withMarks(OLD, moved, LIVE)).toThrow(/read differently.*case a, repeat 0/);
  });

  it('T57 (X3-5): refuses a live run that is not the one the baseline came from', () => {
    const replay = replayOf([markedRun(0, '2', 'right'), markedRun(1, '7', 'wrong'), markedRun(2, '2', 'right')]);
    expect(() => withMarks(OLD, replay, file({ sha: 'other' }))).toThrow(/baseline came from abc/);
    expect(() => withMarks(OLD, replay, { ...LIVE, mode: 'replay' })).toThrow(/live run/);
  });

  it('T57 (X3-5): marksForAll changes every baseline or none', () => {
    const replay = replayOf([markedRun(0, '2', 'right'), markedRun(1, '7', 'wrong'), markedRun(2, '2', 'right')]);
    const other = { ...OLD, model: 'deepseek-flash' };
    expect(() => marksForAll([OLD, other], replay, LIVE)).toThrow(/no deepseek-flash\/low/);
    expect(marksForAll([OLD], replay, LIVE).map((b) => b.metrics.marked)).toEqual([6]);
  });

  it('a live run widens the silent-wrong-mark gate by its band ÷ √repeats; unset stays unset (warn only)', () => {
    const base = withMarks(OLD, replayOf([markedRun(0, '2', 'right'), markedRun(1, '7', 'wrong'), markedRun(2, '2', 'right')]), LIVE);
    const worse = file({ metrics: [{ ...base.metrics, silentWrongMarkRate: base.metrics.silentWrongMarkRate! + 0.2 }] });
    expect(compareRun(worse, [base], { ...GATES, silentWrongMarkRise: 0 }).ok).toBe(true); // band 0.5 ÷ √3 = 0.29
    expect(compareRun({ ...worse, mode: 'replay' }, [base], { ...GATES, silentWrongMarkRise: 0 }).ok).toBe(false);
    expect(compareRun(worse, [base], GATES).ok).toBe(true);
  });
});
