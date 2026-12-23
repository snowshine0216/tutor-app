import { describe, expect, it } from 'vitest';
import { metrics, percentile, type CaseRun } from './metrics';
import type { Truth } from './truth';

const truth = (c: string, items: { n: number; part?: string; answer: string }[], skipped: number[] = []): Truth => ({
  case: c, subject: 'math', image: `${c}.png`, title: c, tags: [], skipped,
  items: items.map((it) => ({ ...it, question: `q${it.n}`, mark: 'right' as const })),
});
const SET = [
  truth('s01', [{ n: 1, answer: '13' }, { n: 2, answer: '12' }, { n: 3, answer: '<' }], [4]),
  truth('s04', [{ n: 1, part: '算式', answer: '16-7=9' }, { n: 1, part: '答', answer: '9' }]),
];
const read = (n: number, student_answer: string, read_confidence = 0.9, part?: string) => ({ n, student_answer, read_confidence, ...(part ? { part } : {}) });
const run = (c: string, items: CaseRun['items'], over: Partial<CaseRun> = {}): CaseRun =>
  ({ case: c, model: 'qwen', effort: 'low', repeat: 1, ok: true, latencyMs: 1000, cost: 0.002, currency: 'CNY', items, ...over });
const S01_RIGHT = [read(1, '13'), read(2, '12'), read(3, '<')];
const S04_RIGHT = [read(1, '16-7=9', 0.9, '算式'), read(1, '9', 0.9, '答')];
const one = (runs: CaseRun[]) => metrics(SET, runs)[0];

describe('metrics: one row per model × effort over every case and repeat', () => {
  it('reading accuracy per blank, with readings normalised as the lab does (" 13 ", "＜") and parts matched by n + part', () => {
    const m = one([run('s01', [read(1, ' 13 '), read(2, '13'), read(3, '＜')]), run('s04', S04_RIGHT)]);
    expect(m).toMatchObject({ blanks: 5, correct: 4, accuracy: 0.8 });
  });

  it('v0.6.1 (R63): a Lab label\'s two blanks of one number, read in the other order and with commas, both count right', { meta: { guards: ['R63.6'] } }, () => {
    const lab = { case: 'real-y', skipped: [], items: [{ n: 4, answer: '9 10 11 12 13' }, { n: 4, answer: '5' }] };
    const m = metrics([lab], [run('real-y', [read(4, '5'), read(4, '9,10,11,12,13')])])[0];
    expect(m).toMatchObject({ blanks: 2, correct: 2, extra: 0, missed: 0, silentMisreads: 0 });
  });

  it('a Lab label has no parts: its two steps of one question match by n and order (truthFromColumn keeps the model\'s order)', () => {
    const lab = { case: 'real-x', skipped: [], items: [{ n: 1, answer: '19-7=12' }, { n: 1, answer: '' }, { n: 2, answer: '5' }] };
    const m = metrics([lab], [run('real-x', [read(1, '19-7=12', 0.9, '算式'), read(1, '', 0.9, '答'), read(2, '6')])])[0];
    expect(m).toMatchObject({ blanks: 3, correct: 2, missed: 0, silentMisreads: 1 });
  });

  it('silent misread: a wrong reading at confidence ≥ CONFIRM_BELOW (no confirm step); a doubtful wrong one is not silent', () => {
    const m = one([run('s01', [read(1, '13'), read(2, '13', 0.85), read(3, '>', 0.6)]), run('s04', S04_RIGHT)]);
    expect(m).toMatchObject({ silentMisreads: 1, silentMisreadRate: 0.2 });
  });

  it('confirm rate: readings below CONFIRM_BELOW (or with no confidence) among the readings returned', () => {
    const m = one([run('s01', [read(1, '13', 0.5), { n: 2, student_answer: '12' }, read(3, '<')]), run('s04', S04_RIGHT)]);
    expect(m.confirmRate).toBeCloseTo(2 / 5);
  });

  it('a cut-off question that was read is a guess (R6); an item not in the truth is extra; a blank not read is missed', () => {
    const m = one([run('s01', [...S01_RIGHT.slice(0, 2), read(4, '12')]), run('s04', [...S04_RIGHT, read(9, '7')])]);
    expect(m).toMatchObject({ guessedSkipped: 1, extra: 1, missed: 1, correct: 4 });
  });

  it('P3 review #4: on a sheet with a cut-off question, a reading the truth cannot place is a guess whatever its number', () => {
    const renumbered = { n: 7, student_answer: '12', read_confidence: 0.9 };
    const unnumbered = { student_answer: '12', read_confidence: 0.9 } as unknown as ReturnType<typeof read>;
    expect(one([run('s01', [...S01_RIGHT, renumbered]), run('s04', S04_RIGHT)])).toMatchObject({ guessedSkipped: 1, extra: 0 });
    expect(one([run('s01', [...S01_RIGHT, unnumbered]), run('s04', S04_RIGHT)])).toMatchObject({ guessedSkipped: 1, extra: 0 });
    expect(one([run('s01', S01_RIGHT), run('s04', [...S04_RIGHT, read(2, '3')])])).toMatchObject({ guessedSkipped: 0, extra: 1 });
  });

  it('a failed run counts its blanks as not read, and its cost, but not its latency', () => {
    const m = one([run('s01', S01_RIGHT, { latencyMs: 1000 }), run('s04', [], { ok: false, latencyMs: 30000, cost: 0.001 })]);
    expect(m).toMatchObject({ runs: 2, failed: 1, blanks: 5, correct: 3, accuracy: 0.6, missed: 2, p50Ms: 1000, p90Ms: 1000 });
    expect(m.costPerSheet).toBeCloseTo(0.0015);
  });

  it('run-to-run agreement: the share of blanks read the same way in every repeat of a case', () => {
    const m = one([
      run('s01', S01_RIGHT, { repeat: 1 }), run('s01', [read(1, '13'), read(2, '13'), read(3, '<')], { repeat: 2 }),
      run('s04', S04_RIGHT, { repeat: 1 }), run('s04', S04_RIGHT, { repeat: 2 }),
    ]);
    expect(m.agreement).toBeCloseTo(4 / 5);
  });

  it('latency p50 / p90 by nearest rank over the successful runs', () => {
    expect(percentile([5, 1, 3, 2, 4], 0.5)).toBe(3);
    expect(percentile([5, 1, 3, 2, 4], 0.9)).toBe(5);
    expect(percentile([], 0.5)).toBe(0);
  });

  it('keeps models and efforts apart, sorted by model then effort', () => {
    const rows = metrics(SET, [run('s01', S01_RIGHT, { model: 'qwen' }), run('s01', S01_RIGHT, { model: 'deepseek' }), run('s01', S01_RIGHT, { model: 'qwen', effort: 'high' })]);
    expect(rows.map((r) => `${r.model}/${r.effort}`)).toEqual(['deepseek/low', 'qwen/low', 'qwen/high']);
  });

  it('a run for a case with no truth is ignored, not scored against nothing', () => {
    expect(one([run('s01', S01_RIGHT), run('zz', [read(1, '1')])]).runs).toBe(1);
  });
});

describe('T52d: the marks she sees, against the expected marks (P3 review #5)', () => {
  const marked = (n: number, ans: string, mark: 'right' | 'wrong' | 'blank' | 'suspect', conf = 0.9) => ({ ...read(n, ans, conf), mark });
  const S04_MARKED = S04_RIGHT.map((r) => ({ ...r, mark: 'right' as const }));

  it('a right answer marked wrong is a wrong mark, silent unless the app asks her first', { meta: { guards: ['R36.1'] } }, () => {
    const m = one([run('s01', [marked(1, '13', 'wrong'), marked(2, '12', 'wrong', 0.5), marked(3, '<', 'right')]), run('s04', S04_MARKED)]);
    expect(m).toMatchObject({ marked: 5, wrongMarks: 2, silentWrongMarks: 1, silentWrongMarkRate: 0.2, missedMistakes: 0 });
  });

  it('a wrong answer marked right is a missed mistake; a suspect mark is neither', () => {
    const t = { ...SET[0], items: SET[0].items.map((it) => ({ ...it, mark: it.n === 1 ? ('wrong' as const) : it.mark })) };
    const m = metrics([t], [run('s01', [marked(1, '13', 'right'), marked(2, '12', 'suspect'), marked(3, '<', 'right')])])[0];
    expect(m).toMatchObject({ marked: 3, wrongMarks: 0, missedMistakes: 1 });
  });

  it('readings without a mark (runs recorded before T52d) or a truth without marks (a Lab label) count no marks', () => {
    expect(one([run('s01', S01_RIGHT), run('s04', S04_RIGHT)])).toMatchObject({ marked: 0, silentWrongMarkRate: null });
    const lab = { case: 'real-x', skipped: [], items: [{ n: 1, answer: '5' }] };
    expect(metrics([lab], [run('real-x', [marked(1, '5', 'wrong')])])[0]).toMatchObject({ marked: 0, wrongMarks: 0 });
  });

  it('P3 review #8: silent misreads are a share of the blanks read, so a failed run does not lower the rate', () => {
    const m = one([run('s01', [read(1, '13'), read(2, '13'), read(3, '<')]), run('s04', [], { ok: false })]);
    expect(m.silentMisreads).toBe(1);
    expect(m.silentMisreadRate).toBeCloseTo(1 / 3);
    expect(m.accuracy).toBeCloseTo(2 / 5); // a failed run still costs accuracy: she got no marks at all
  });
});
