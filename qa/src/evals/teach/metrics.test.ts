import { expect, it } from 'vitest';
import { estimateTeachCny, formatTeachReport, type TeachRecordedTalk } from './index';

const offPeak = new Date('2026-12-27T06:34:00Z');
const peak = new Date('2026-12-28T06:34:00Z');

it('EVAL: estimates recorded usage including reasoning and all distinct planner attempts', { meta: { guards: ['R365.61'] } }, () => {
  const sample = { cases: 14, talks: 28, model: 'deepseek-flash', fx: 7.1 };
  const est = estimateTeachCny({ ...sample, at: offPeak });
  expect([est.pickCalls, est.planCalls, est.speakCalls]).toEqual([14, 23, 17]);
  // First live run, counted once per call: 41542 input, 12160 cached, 59151 output incl. 47377 reasoning.
  const total = ((41542 - 12160) * 0.15 + 12160 * 0.003 + 59151 * 0.6) * 7.1 / 1e6;
  expect(est.cny).toBeCloseTo(total, 7);
  expect(estimateTeachCny({ ...sample, at: peak }).cny).toBeCloseTo(2 * total, 7);
});

const call = (latencyMs: number) => ({ text: '', latencyMs, usage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 } });
const record = (caseId: string, pick: number, plan: number[], speak: number[]): TeachRecordedTalk => ({
  id: caseId, caseId, provider: 'deepseek', model: 'deepseek-flash', effort: 'low',
  pickCalls: [call(pick)], planCalls: plan.map(call), speakCalls: speak.map(call), promptDigests: { pick: [], plan: [], speak: [] },
});

it('EVAL: reports actual spend and model waits including both attempts of retried plans', { meta: { guards: ['R365.63'] } }, () => {
  const a = record('a', 1000, [2000, 3000], [1000]);
  const b = record('b', 3000, [4000], [2000, 6000]);
  const c = record('c', 2000, [4000, 8000], []);
  const report = formatTeachReport([], { recording: [a, { ...a, id: 'a:sibling', speakCalls: [] }, b, c], spentCny: 0.283534 });
  expect(report).toContain('Actual cost: ¥0.2835');
  expect(report).toContain('note choice (3): median 2.000 s, slowest 3.000 s');
  expect(report).toContain('plan including any retry (3): median 5.000 s, slowest 12.000 s');
  expect(report).toContain('plan with a retry (2): median 8.500 s, slowest 12.000 s');
  expect(report).toContain('spoken line (3): median 2.000 s, slowest 6.000 s');
});

it('EVAL: current estimate bills the longer prompts and hint checks at provider prices', { meta: { guards: ['R367.69'] } }, () => {
  const sample = { cases: 14, talks: 28, model: 'deepseek-flash', fx: 7.1, at: offPeak };
  const historical = estimateTeachCny(sample);
  const projection = { plannerInput: 40_000, hintOutput: 3_000, speakerInput: 8_000, speakerCalls: 19 };
  const updated = estimateTeachCny({ ...sample, projection });
  expect(updated.speakCalls).toBe(19);
  expect(updated.cny).toBeGreaterThan(historical.cny);
});
