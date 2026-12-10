// D27: explanations and hints for the wrong / blank items of a checked sheet, from the practice & explanations model.
import type { Subject } from '@tutor/shared';
import { callAndParse, type BrainDeps } from './call';
import { explainPrompt, type ExplainInput } from './prompts';
import { parseExplain, type ExplainResult } from './parse';

export type Explanation = { explain_zh?: string; explain_en?: string; hint_zh?: string; hint_en?: string };
type Input = { subject: Subject; worksheetId: string; items: readonly ExplainInput[] };

const clean = ({ i: _i, ...e }: ExplainResult): Explanation =>
  Object.fromEntries(Object.entries(e).filter(([, v]) => typeof v === 'string' && v.trim())) as Explanation;

// Matched by "i"; a reply without "i" is matched by position. Missing items get {}.
export const alignExplanations = (reply: readonly ExplainResult[], count: number): Explanation[] => {
  const byI = new Map(reply.filter((e) => e.i !== undefined).map((e) => [e.i as number, e]));
  const pick = (k: number) => (byI.size ? byI.get(k) : reply[k]);
  return Array.from({ length: count }, (_, k) => { const e = pick(k); return e ? clean(e) : {}; });
};

export const explainItems = async (d: BrainDeps, input: Input): Promise<Explanation[]> => {
  const reply = await callAndParse(d, { prompt: explainPrompt(input.subject, input.items) }, parseExplain, { purpose: 'explain', ref: input.worksheetId });
  return alignExplanations(reply, input.items.length);
};
