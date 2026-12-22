// Pure: what a live grading eval is expected to cost, and whether it may start (docs/SPEC-qa.md Rule 4, QD3).
import { requireSpend } from '../../../backend/src/safety';
import type { BrainProvider } from '../../../backend/src/brain/types';
import { brainCost, toBoth } from '../../../backend/src/usage/cost';

// One grading call, a little above what the Lab measured on her sheets in 2026-12 (Qwen ≈ 2.4k in / 1.8k out,
// DeepSeek ≈ 1.6k in / 4.8k out on average). The budget check during the run catches a longer reply.
const PER_CALL = { inputTokens: 3000, cachedInputTokens: 0, outputTokens: 5000 };

// One note pick (F08): one question, and the subject's note titles with the start of each body (her 20 English notes
// come to about 2,500 tokens in). 62 recorded single-question picks averaged under 140 tokens out, the longest 698.
export const PICK_CALL = { inputTokens: 2500, cachedInputTokens: 0, outputTokens: 1500 };

type Calls = { model: string; calls: number };

export const estimateCny = (plan: readonly Calls[], o: { fx: number; at: Date }, perCall = PER_CALL): number =>
  plan.reduce((sum, p) => {
    const c = brainCost(p.model, perCall, o.at);
    if (c.unpriced) throw new Error(`no price for ${p.model} in backend/src/usage/prices.ts, so its cost cannot be estimated`);
    return sum + toBoth(c.cost, c.currency, o.fx).cny * p.calls;
  }, 0);

type LiveInput = { env: Record<string, string | undefined>; envFileText: string; estimateCny: number; budgetCny: number };

/** Why a live run may not start, or null when it may. */
export const liveRefusal = (i: LiveInput): string | null => {
  try {
    requireSpend(i.env, i.envFileText);
  } catch (e) {
    return (e as Error).message;
  }
  if (!Number.isFinite(i.budgetCny) || i.budgetCny <= 0) return `The budget must be a positive number of ¥ (got ${i.budgetCny}).`;
  return i.estimateCny > i.budgetCny
    ? `The estimated ¥${i.estimateCny.toFixed(2)} is over the budget of ¥${i.budgetCny}. Raise --budget only after the parent agrees.`
    : null;
};

/** Checked before every provider request, including the app's parse retry. */
export const budgetProblem = (spentCny: number, budgetCny?: number): string | undefined =>
  budgetCny !== undefined && spentCny >= budgetCny
    ? `stopped at the budget: spent ¥${spentCny.toFixed(4)} of ¥${budgetCny}` : undefined;

export const withinBudget = (provider: BrainProvider, spent: () => number, budgetCny?: number): BrainProvider => ({
  ...provider,
  complete: async (req) => {
    const problem = budgetProblem(spent(), budgetCny);
    if (problem) throw new Error(problem);
    return provider.complete(req);
  },
});
