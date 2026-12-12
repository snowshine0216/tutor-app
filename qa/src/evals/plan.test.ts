import { describe, expect, it } from 'vitest';
import { fakeProvider } from '../../../backend/src/brain/fake';
import type { EvalCase } from './grading';
import type { Recorded } from './replies';
import { evalMarkdown, freeName, liveJobs, replayJobs } from './plan';
import type { Metrics } from './metrics';

const c = (id: string): EvalCase => ({ id, subject: 'math', truth: { case: id, skipped: [], items: [] }, image: () => ({ mime: 'image/png', base64: '' }) });
const rec = (cs: string, provider: 'qwen' | 'deepseek', effort: string, repeat = 0): Recorded =>
  ({ case: cs, provider, model: provider === 'qwen' ? 'qwen3.8-flash' : 'deepseek-flash', effort, repeat, calls: [] });

describe('replayJobs: the recorded runs of the chosen cases', () => {
  const recorded = [rec('a', 'qwen', 'low'), rec('a', 'deepseek', 'low'), rec('b', 'qwen', 'off', 1), rec('gone', 'qwen', 'low')];

  it('replays every recorded run of a known case, and names the ones whose case is not in the set', () => {
    const { jobs, unmatched } = replayJobs([c('a'), c('b')], recorded, {});
    expect(jobs.map((j) => [j.c.id, j.provider().model, j.effort, j.repeat])).toEqual([
      ['a', 'qwen3.8-flash', 'low', 0], ['a', 'deepseek-flash', 'low', 0], ['b', 'qwen3.8-flash', 'off', 1],
    ]);
    expect(unmatched).toEqual(['gone (qwen3.8-flash/low #0)']);
  });

  it('keeps only the asked models and effort', () => {
    const { jobs } = replayJobs([c('a'), c('b')], recorded, { providers: ['qwen'], effort: 'low' });
    expect(jobs.map((j) => j.c.id)).toEqual(['a']);
  });
});

describe('liveJobs: every case × model × repeat', () => {
  it('runs the repeats of one case together, model by model', () => {
    const jobs = liveJobs([c('a'), c('b')], [fakeProvider([], 'qwen3.8-flash'), fakeProvider([])], 'low', 2);
    expect(jobs.map((j) => `${j.c.id}:${j.provider().model}:${j.repeat}`)).toEqual([
      'a:qwen3.8-flash:0', 'a:qwen3.8-flash:1', 'b:qwen3.8-flash:0', 'b:qwen3.8-flash:1',
      'a:deepseek-flash:0', 'a:deepseek-flash:1', 'b:deepseek-flash:0', 'b:deepseek-flash:1',
    ]);
  });
});

describe('evalMarkdown', () => {
  const m: Metrics = {
    model: 'qwen3.8-flash', effort: 'low', runs: 30, failed: 1, blanks: 120, correct: 114, accuracy: 0.95, silentMisreads: 2, silentMisreadRate: 2 / 120,
    confirmRate: 0.1, guessedSkipped: 0, extra: 1, missed: 3, agreement: 0.97, p50Ms: 9000, p90Ms: 15000, costPerSheet: 0.008, currency: 'CNY',
    marked: 100, wrongMarks: 3, silentWrongMarks: 2, silentWrongMarkRate: 0.02, missedMistakes: 1,
  };

  it('shows the silent misreads first, then accuracy, and what the run cost', () => {
    const md = evalMarkdown({ suite: 'grading', set: 'synthetic', mode: 'live', sha: 'abc1234', at: '2026-12-11T10:00:00Z', metrics: [m], spentCny: 0.24, notes: ['stopped at the budget'] });
    expect(md).toContain('| qwen3.8-flash | low | 2 (1.7%) | 95.0% (114/120) |');
    expect(md).toContain('97.0%');
    expect(md).toContain('spent ¥0.2400');
    expect(md).toContain('- stopped at the budget');
  });

  it('T52d: shows the wrong marks she would see (silent / all) and the mistakes marked right', () => {
    const md = evalMarkdown({ suite: 'grading', set: 'synthetic', mode: 'replay', sha: 'x', at: 't', metrics: [m, { ...m, model: 'old', marked: 0, silentWrongMarkRate: null }], spentCny: 0, notes: [] });
    expect(md).toContain('| Wrong marks: silent / all | Mistakes marked right |');
    expect(md).toContain('| 2 (2.0%) / 3 | 1 |');
    expect(md).toContain('| — | — |');
  });

  it('says plainly when nothing ran', () => {
    expect(evalMarkdown({ suite: 'grading', set: 'real', mode: 'replay', sha: 'x', at: 't', metrics: [], spentCny: 0, notes: [] })).toMatch(/No runs/);
  });
});

describe('freeName: a run never overwrites another run started in the same second', () => {
  it('T52: keeps a free name and numbers a taken one', () => {
    expect(freeName('20261211-122239-302edb9-eval', () => false)).toBe('20261211-122239-302edb9-eval');
    const taken = new Set(['a', 'a-2']);
    expect(freeName('a', (n) => taken.has(n))).toBe('a-3');
  });
});
