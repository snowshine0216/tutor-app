import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fakeProvider } from '../../../backend/src/brain/fake';
import type { BrainProvider } from '../../../backend/src/brain/types';
import { runCase, runJobs, type EvalCase, type Job } from './grading';
import { replayProvider, type Recorded } from './replies';
import { metrics } from './metrics';
import type { Truth } from './truth';

const SET = new URL('../../evals/grading/synthetic/', import.meta.url);
const truthOf = (id: string): Truth => JSON.parse(readFileSync(new URL(`${id}.truth.json`, SET), 'utf8')) as Truth;
const S03 = truthOf('s03-compare');
const caseOf = (t: Truth): EvalCase => ({ id: t.case, subject: t.subject, truth: t, image: () => ({ mime: 'image/png', base64: 'eA==' }) });
const NOW = () => new Date('2026-12-11T12:00:00Z'); // off-peak for DeepSeek

// A reply that reads every blank exactly as she wrote it, sure of each reading.
const exactReply = (t: Truth, change: (it: Truth['items'][number]) => Partial<Record<string, unknown>> = () => ({})) => JSON.stringify({
  subject: t.subject, title: t.title, skipped: [],
  items: t.items.map((it) => ({
    n: it.n, ...(it.part ? { part: it.part } : {}), question: it.question, student_answer: it.answer, read_confidence: 0.95,
    correct_answer: it.answer, is_correct: it.mark === 'right', skill: 'x', ...(it.check ? { check: it.check } : {}), ...change(it),
  })),
});

describe('runCase: one case through the app\'s own grading path (reply → parse → calculator), no cache', () => {
  it('turns the reply into readings, with the call\'s latency and cost', async () => {
    const { run } = await runCase({ provider: fakeProvider([exactReply(S03)]), effort: 'low', c: caseOf(S03), repeat: 0, now: NOW });
    expect(run).toMatchObject({ case: S03.case, model: 'deepseek-flash', effort: 'low', repeat: 0, ok: true, latencyMs: 1234, currency: 'USD' });
    expect(run.cost).toBeGreaterThan(0);
    expect(run.items).toHaveLength(S03.items.length);
    expect(run.items[0].question).toBe(S03.items[0].question); // T52: readings keep the question, so labels pair by text
    expect(metrics([S03], [run])[0]).toMatchObject({ accuracy: 1, silentMisreads: 0 });
  });

  it('T52d: each reading keeps the mark she sees, after the calculator', async () => {
    const { run } = await runCase({ provider: fakeProvider([exactReply(S03, () => ({ is_correct: false }))]), effort: 'low', c: caseOf(S03), repeat: 0, now: NOW });
    expect(run.items.map((it) => it.mark)).toEqual(S03.items.map((it) => it.mark));
  });

  it('a ">" read as "<" at 0.85 is a silent misread (R7)', async () => {
    const first = S03.items.find((it) => it.answer === '>') as Truth['items'][number];
    const reply = exactReply(S03, (it) => (it === first ? { student_answer: '<', read_confidence: 0.85 } : {}));
    const { run } = await runCase({ provider: fakeProvider([reply]), effort: 'low', c: caseOf(S03), repeat: 0, now: NOW });
    expect(metrics([S03], [run])[0].silentMisreads).toBe(1);
  });

  it('an unreadable reply (twice) is a failed run that still costs money', async () => {
    const { run, recorded } = await runCase({ provider: fakeProvider(['not json', 'still not']), effort: 'low', c: caseOf(S03), repeat: 1, now: NOW });
    expect(run).toMatchObject({ ok: false, items: [], repeat: 1 });
    expect(run.cost).toBeGreaterThan(0);
    expect(recorded.calls).toHaveLength(2);
  });

  it('a provider error is a failed run, recorded so replay fails the same way', async () => {
    const { run, recorded } = await runCase({ provider: fakeProvider([new Error('HTTP 429')]), effort: 'low', c: caseOf(S03), repeat: 0, now: NOW });
    expect(run).toMatchObject({ ok: false, error: expect.stringContaining('HTTP 429') });
    expect(recorded.calls).toEqual([{ error: 'HTTP 429' }]);
  });
});

describe('replay: the recorded replies of a live run, re-scored for free', () => {
  it('reproduces the live run exactly, without the photo', async () => {
    const live = await runCase({ provider: fakeProvider(['oops', exactReply(S03)]), effort: 'low', c: caseOf(S03), repeat: 2, now: NOW });
    const noPhoto: EvalCase = { ...caseOf(S03), image: () => { throw new Error('replay must not read the photo'); } };
    const again = await runCase({ provider: replayProvider(live.recorded), effort: 'low', c: noPhoto, repeat: 2, now: NOW, replay: true });
    expect(again.run).toEqual(live.run);
  });

  it('a recorded provider error fails again', async () => {
    const rec: Recorded = { case: S03.case, provider: 'qwen', model: 'qwen3.8-flash', effort: 'low', repeat: 0, calls: [{ error: 'timeout' }] };
    const { run } = await runCase({ provider: replayProvider(rec), effort: 'low', c: caseOf(S03), repeat: 0, now: NOW, replay: true });
    expect(run).toMatchObject({ ok: false, model: 'qwen3.8-flash', currency: 'CNY', error: expect.stringContaining('timeout') });
  });

  it('runs out of recorded replies loudly instead of calling a model', async () => {
    const rec: Recorded = { case: S03.case, provider: 'qwen', model: 'qwen3.8-flash', effort: 'low', repeat: 0, calls: [] };
    const { run } = await runCase({ provider: replayProvider(rec), effort: 'low', c: caseOf(S03), repeat: 0, now: NOW, replay: true });
    expect(run.error).toMatch(/no recorded reply/);
  });
});

describe('runJobs: one job after another, stopping at the budget', () => {
  const pricey = (): BrainProvider => fakeProvider([exactReply(S03)]);
  const jobs: Job[] = [0, 1, 2].map((repeat) => ({ c: caseOf(S03), repeat, effort: 'low', provider: pricey }));

  it('T57 X3-2: an unreadable reply cannot start a paid retry after reaching the budget', async () => {
    const p = fakeProvider(['not json', exactReply(S03)]);
    const out = await runJobs([{ c: caseOf(S03), repeat: 0, effort: 'low', provider: () => p }], { now: NOW, budgetCny: 1e-9, fx: 7.1 });
    expect(p.calls).toHaveLength(1);
    expect(out.runs[0]).toMatchObject({ ok: false, error: expect.stringContaining('budget') });
    expect(out.recorded[0].calls).toHaveLength(1);
    expect(out.spentCny).toBeGreaterThan(0);
    expect(out.stopped).toMatch(/budget/);
  });

  it('runs every job when no budget is set (replay)', async () => {
    const out = await runJobs(jobs, { now: NOW });
    expect(out.runs.map((r) => r.repeat)).toEqual([0, 1, 2]);
    expect(out.stopped).toBeUndefined();
  });

  it('stops before the next call once the spend reaches the budget', async () => {
    const out = await runJobs(jobs, { now: NOW, budgetCny: 1e-9, fx: 7.1 });
    expect(out.runs).toHaveLength(1);
    expect(out.stopped).toMatch(/budget/);
  });
});
