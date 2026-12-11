// The judge's calls (T53b): one per label item, each reply recorded so a later replay (or a new rubric parse) is free.
import { brainCost, toBoth } from '../../../backend/src/usage/cost';
import type { BrainProvider, Effort } from '../../../backend/src/brain/types';
import { judgePrompt, parseJudge, type Verdict } from './judge';
import type { LabelItem } from './labels';

export type JudgeRecorded = { item: string; provider: string; model: string; effort: string; text?: string; error?: string };
export type JudgeResult = { verdicts: Verdict[]; recorded: JudgeRecorded[]; errors: string[]; spentCny: number; stopped?: string };
type Options = { effort: Effort; now: () => Date; fx: number; budgetCny?: number };

const judgeOne = async (item: LabelItem, p: BrainProvider, o: Options): Promise<{ verdicts: Verdict[]; recorded: JudgeRecorded; cny: number }> => {
  const head = { item: item.id, provider: p.id, model: p.model, effort: o.effort };
  try {
    const r = await p.complete({ prompt: judgePrompt(item), effort: o.effort });
    const { cost, currency } = brainCost(p.model, r.usage, o.now());
    return { verdicts: parseJudge(item, r.text), recorded: { ...head, text: r.text }, cny: toBoth(cost, currency, o.fx).cny };
  } catch (e) {
    return { verdicts: parseJudge(item, ''), recorded: { ...head, error: (e as Error).message }, cny: 0 };
  }
};

export const runJudge = async (items: readonly LabelItem[], provider: () => BrainProvider, o: Options): Promise<JudgeResult> =>
  items.reduce<Promise<JudgeResult>>(async (accP, item) => {
    const acc = await accP;
    if (acc.stopped) return acc;
    if (o.budgetCny !== undefined && acc.spentCny >= o.budgetCny) return { ...acc, stopped: `stopped at the budget: spent ¥${acc.spentCny.toFixed(4)} of ¥${o.budgetCny}` };
    const r = await judgeOne(item, provider(), o);
    return {
      verdicts: [...acc.verdicts, ...r.verdicts], recorded: [...acc.recorded, r.recorded], spentCny: acc.spentCny + r.cny,
      errors: r.recorded.error ? [...acc.errors, `${item.id}: ${r.recorded.error}`] : acc.errors,
    };
  }, Promise.resolve({ verdicts: [], recorded: [], errors: [], spentCny: 0 }));

/** Free: the recorded judge replies through today's parse. */
export const replayJudge = (items: readonly LabelItem[], recorded: readonly JudgeRecorded[]): Verdict[] =>
  items.flatMap((item) => parseJudge(item, recorded.find((r) => r.item === item.id)?.text ?? ''));
