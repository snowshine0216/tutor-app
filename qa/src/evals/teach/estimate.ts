// Project the first live recording's usage onto the requested suite size.
import type { BrainUsage } from '../../../../backend/src/usage/cost';
import { estimateCny } from '../budget';

// The two children for each case share one picker result and one plan. Output already includes reasoning.
const FIRST_RUN = {
  cases: 14, talks: 28,
  pick: { calls: 14, inputTokens: 6317, cachedInputTokens: 0, outputTokens: 1073 },
  plan: { calls: 23, inputTokens: 30633, cachedInputTokens: 11776, outputTokens: 51710 },
  speak: { calls: 17, inputTokens: 4592, cachedInputTokens: 384, outputTokens: 6368 },
};

type Projection = { plannerInput: number; hintOutput: number; speakerInput: number; speakerCalls: number; readerInput?: number; readerCalls?: number; readerOutput?: number };
type EstimateInput = { projection?: Projection; cases: number; talks: number; model: string; fx: number; at: Date };
type TeachEstimate = { cny: number; pickCalls: number; planCalls: number; speakCalls: number; readCalls: number; model: string };

const project = (sample: BrainUsage & { calls: number }, scale: number, o: EstimateInput) => {
  const calls = Math.ceil(sample.calls * scale);
  const usage = { inputTokens: sample.inputTokens / sample.calls, cachedInputTokens: sample.cachedInputTokens / sample.calls, outputTokens: sample.outputTokens / sample.calls };
  return { calls, cny: estimateCny([{ model: o.model, calls }], o, usage) };
};

export const estimateTeachCny = (o: EstimateInput): TeachEstimate => {
  const pick = project(FIRST_RUN.pick, o.cases / FIRST_RUN.cases, o);
  const plan = project(FIRST_RUN.plan, o.cases / FIRST_RUN.cases, o);
  const speak = project(FIRST_RUN.speak, o.talks / FIRST_RUN.talks, o);
  if (o.projection) return currentEstimate(o, o.projection, pick, plan);
  return { cny: pick.cny + plan.cny + speak.cny, pickCalls: pick.calls, planCalls: plan.calls, speakCalls: speak.calls, readCalls: 0, model: o.model };
};

const currentEstimate = (o: EstimateInput, usage: Projection, pick: { calls: number; cny: number }, plan: { calls: number }) => {
  const projected = (input: number, output: number) => estimateCny([{ model: o.model, calls: 1 }], o,
    { inputTokens: input, cachedInputTokens: 0, outputTokens: output });
  const planOutput = Math.ceil(plan.calls * FIRST_RUN.plan.outputTokens / FIRST_RUN.plan.calls) + usage.hintOutput;
  const speakOutput = Math.ceil(usage.speakerCalls * FIRST_RUN.speak.outputTokens / FIRST_RUN.speak.calls);
  const cny = pick.cny + projected(usage.plannerInput, planOutput) + projected(usage.speakerInput, speakOutput) + projected(usage.readerInput ?? 0, usage.readerOutput ?? 0);
  return { cny, pickCalls: pick.calls, planCalls: plan.calls, speakCalls: usage.speakerCalls, readCalls: usage.readerCalls ?? 0, model: o.model };
};
