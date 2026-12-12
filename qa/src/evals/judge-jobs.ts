// The judge's calls (T53b): one per label item, each reply recorded so a later replay (or a new rubric parse) is free.
import { createHash } from 'node:crypto';
import { brainCost, toBoth } from '../../../backend/src/usage/cost';
import type { BrainProvider, Effort } from '../../../backend/src/brain/types';
import { judgePrompt, parseJudge, type Verdict } from './judge';
import type { LabelItem } from './labels';

export type JudgeRecorded = { item: string; provider: string; model: string; effort: string; inputHash?: string; promptHash?: string; sourceRevision?: string; text?: string; error?: string };
export type JudgeResult = { verdicts: Verdict[]; recorded: JudgeRecorded[]; errors: string[]; spentCny: number; stopped?: string };
type Options = { effort: Effort; now: () => Date; fx: number; budgetCny?: number };

const hash = (text: string) => createHash('sha256').update(text).digest('hex');
export const judgeIdentity = (item: LabelItem) => ({ inputHash: hash(JSON.stringify([item.id, item.kind, item.source, item.show])), promptHash: promptHash(item) });
const promptHash = (item: LabelItem) => createHash('sha256').update(judgePrompt(item)).digest('hex');

const judgeOne = async (item: LabelItem, p: BrainProvider, o: Options): Promise<{ verdicts: Verdict[]; recorded: JudgeRecorded; cny: number }> => {
  const head = { item: item.id, provider: p.id, model: p.model, effort: o.effort, ...judgeIdentity(item) };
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
  items.flatMap((item) => {
    const r = recorded.find((r) => r.item === item.id);
    if (r && (!r.promptHash || r.inputHash !== judgeIdentity(item).inputHash)) throw new Error(`${item.id}: recorded judge prompt does not match this item and rubric`);
    return parseJudge(item, r?.text ?? '');
  });

/** Re-parsing old replies preserves the rubric they answered. Surface any change in the current prompt. */
export const judgeReplayNotes = (items: readonly LabelItem[], recorded: readonly JudgeRecorded[]): string[] =>
  items.flatMap((item) => {
    const r = recorded.find((x) => x.item === item.id);
    return r?.promptHash && r.promptHash !== promptHash(item)
      ? [`${item.id}: historical judge prompt differs from today's prompt; this verdict answers the recorded rubric${r.sourceRevision ? ` at ${r.sourceRevision}` : ''}`] : [];
  });
