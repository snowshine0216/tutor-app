// D27: explanations and hints for the wrong / blank items of a checked sheet, from the practice & explanations model.
import { withoutAnswerHints, type Subject } from '@tutor/shared';
import { callAndParse, type BrainDeps } from './call';
import { explainPrompt, type ExplainInput } from './prompts';
import { parseExplain, type ExplainResult } from './parse';

export type Explanation = { explain_zh?: string; explain_en?: string; hint_zh?: string; hint_en?: string };
type Input = { context?: string; subject: Subject; worksheetId: string; items: readonly ExplainInput[] };

const clean = ({ i: _i, ...e }: ExplainResult): Explanation =>
  Object.fromEntries(Object.entries(e).filter(([, v]) => typeof v === 'string' && v.trim())) as Explanation;

// Matched by "i"; a reply without "i" is matched by position. Missing items get {}.
// A reply numbered 1..n (no 0) is shifted down by one (review 2026-12-10).
const offsetOf = (is: readonly number[], count: number) => (is.length && !is.includes(0) && is.every((i) => i >= 1 && i <= count) ? 1 : 0);

export const alignExplanations = (reply: readonly ExplainResult[], count: number): Explanation[] => {
  const numbered = reply.filter((e) => e.i !== undefined);
  const off = offsetOf(numbered.map((e) => e.i as number), count);
  const byI = new Map(numbered.map((e) => [(e.i as number) - off, e]));
  const pick = (k: number) => (byI.size ? byI.get(k) : reply[k]);
  return Array.from({ length: count }, (_, k) => { const e = pick(k); return e ? clean(e) : {}; });
};

/** A hint is the first thing she hears, so one that gives the answer is dropped, as in practice (T148). */
const withSafeHints = (e: Explanation, { question, correct }: ExplainInput): Explanation => {
  const { hint_zh, hint_en, ...rest } = e;
  const { answer: _a, q_zh: _z, q_en: _e, ...hints } = withoutAnswerHints({ answer: correct, q_zh: question, q_en: question, hint_zh, hint_en });
  return { ...rest, ...hints };
};

export const explainItems = async (d: BrainDeps, input: Input): Promise<Explanation[]> => {
  const reply = await callAndParse(d, { prompt: explainPrompt(input.subject, input.items, d.profile) + (input.context ?? '') }, parseExplain, { purpose: 'explain', ref: input.worksheetId });
  return alignExplanations(reply, input.items.length).map((e, k) => withSafeHints(e, input.items[k]));
};
