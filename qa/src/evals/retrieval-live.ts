// The live note-pick eval (F08). The estimate is printed first; the provider, and so the key, is opened only after
// ALLOW_SPEND and the budget allow the run; it stops before a call that could pass the budget.
import { DEFAULT_BRAIN } from '../../../backend/src/brain/defaults';
import { BRAIN_MODELS } from '../../../backend/src/brain/registry';
import type { BrainProvider } from '../../../backend/src/brain/types';
import { DEFAULT_SETTINGS } from '../../../backend/src/settings/schema';
import { estimateCny, liveRefusal, PICK_CALL } from './budget';
import type { RetrievalArgs } from './retrieval-args';
import { asksModel, askAll, questionsOf, type Loaded, type Question } from './retrieval-jobs';
import { resultsOf } from './retrieval-score';

export type LiveEdges = {
  env: Record<string, string | undefined>; envFileText: string;
  provider: () => BrainProvider; log: (line: string) => void; now: () => Date;
};

const FX = DEFAULT_SETTINGS.fxRate;

const guard = (questions: readonly Question[], sets: readonly Loaded[], a: RetrievalArgs, e: LiveEdges) => {
  const model = BRAIN_MODELS.find((m) => m.id === DEFAULT_BRAIN.practice.provider)!.model;
  const calls = questions.filter(asksModel).length;
  const estimate = estimateCny([{ model, calls }], { fx: FX, at: e.now() }, PICK_CALL);
  const cases = sets.reduce((n, s) => n + s.set.cases.length, 0);
  e.log(`live: ${cases} cases × ${a.repeats} repeats = ${calls} calls to ${model}, `
    + `estimated ¥${estimate.toFixed(2)} (budget ¥${a.budgetCny})`);
  const refusal = liveRefusal({ env: e.env, envFileText: e.envFileText, estimateCny: estimate, budgetCny: a.budgetCny });
  if (refusal) throw new Error(refusal);
};

export const runLive = async (sets: readonly Loaded[], a: RetrievalArgs, e: LiveEdges) => {
  const questions = questionsOf(sets, a.repeats);
  guard(questions, sets, a, e);
  const provider = e.provider();
  const run = await askAll(questions, {
    effort: DEFAULT_BRAIN.practice.effort, now: e.now, fx: FX, budgetCny: a.budgetCny, providerFor: () => provider,
  });
  return {
    results: resultsOf(questions, run.done, FX), records: run.done.flatMap((d) => d.record ?? []),
    spentCny: run.spentCny, stopped: run.stopped,
  };
};
