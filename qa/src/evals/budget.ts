// Pure: what a live grading eval is expected to cost, and whether it may start (docs/SPEC-qa.md Rule 4, QD3).
import { requireSpend } from '../../../backend/src/safety';
import { DEEPSEEK } from '../../../backend/src/brain/providers/deepseek';
import { buildBody } from '../../../backend/src/brain/providers/openai-compatible';
import { QWEN } from '../../../backend/src/brain/providers/qwen';
import type { BrainProvider, CompleteRequest } from '../../../backend/src/brain/types';
import { brainCost, toBoth } from '../../../backend/src/usage/cost';

// One grading call, a little above what the Lab measured on her sheets in 2026-12 (Qwen ≈ 2.4k in / 1.8k out,
// DeepSeek ≈ 1.6k in / 4.8k out on average). The budget check during the run catches a longer reply.
const PER_CALL = { inputTokens: 3000, cachedInputTokens: 0, outputTokens: 5000 };

// One note pick (F08): one question, and the subject's note titles with the start of each body (under 2,000 tokens in
// for her 20 English notes). 62 recorded single-question picks averaged under 140 tokens out, the longest 698.
export const PICK_CALL = { inputTokens: 2000, cachedInputTokens: 0, outputTokens: 1500 };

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

// What a chat request adds around the prompt, in tokens; a little generous.
const FRAME_TOKENS = 100;
type When = { fx: number; now: () => Date; waitMs: number };

// The most one call can cost: every byte of the prompt as an input token (a token is at least a byte), all the output
// the app's own request allows, and the dearer of the price now and when the eval stops waiting for the reply.
const dearestCny = (model: string, req: CompleteRequest, { fx, now, waitMs }: When): number => {
  const config = [DEEPSEEK, QWEN].find((c) => c.model === model);
  if (!config) throw new Error(`no request settings for ${model}, so the cost of a call has no limit`);
  const usage = { inputTokens: Buffer.byteLength(req.prompt) + FRAME_TOKENS, cachedInputTokens: 0, outputTokens: buildBody(config, req).max_tokens };
  return Math.max(...[0, waitMs].map((later) => estimateCny([{ model, calls: 1 }], { fx, at: new Date(now().getTime() + later) }, usage)));
};

/** A call starts only if what is left of the budget covers the most it can cost: the cap holds with it in flight. */
export const withinCap = (provider: BrainProvider, spent: () => number, budgetCny: number | undefined, when: When): BrainProvider => ({
  ...provider,
  complete: async (req) => {
    if (budgetCny === undefined) return provider.complete(req);
    const [left, most] = [budgetCny - spent(), dearestCny(provider.model, req, when)];
    if (most > left) throw new Error(`stopped at the budget: ¥${left.toFixed(4)} is left of ¥${budgetCny}, and one call can cost ¥${most.toFixed(4)}`);
    return provider.complete(req);
  },
});
