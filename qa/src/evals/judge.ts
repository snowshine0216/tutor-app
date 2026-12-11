// Pure: the rubric judge of practice sets and explanations (T53b, docs/SPEC-qa.md Rule 2 and Rule 3.5). The judge
// comes from the other model family than the generator, answers the same yes/no criteria as the parent's labels, and
// may gate only once it agrees with the parent on enough labels.
import { extractJson } from '../../../backend/src/brain/parse';
import type { BrainProviderId } from '../../../backend/src/brain/types';
import type { Label, LabelItem } from './labels';
import { CRITERIA } from './rubric';

export type Verdict = { item: string; criterion: string; answer: boolean | null; why: string };
export const AGREEMENT_GATE = 0.8;
export const MIN_CELLS = 20;

export const judgeFamily = (generator: BrainProviderId): BrainProviderId => (generator === 'deepseek' ? 'qwen' : 'deepseek');

const WHAT = { practice: 'a practice set of six questions made for her (levels L1-L6, each with its answer key and the hint she sees after a wrong try)', explain: 'the explanation she is shown for one homework answer she got wrong or left blank' };

export const judgePrompt = (item: LabelItem): string => {
  const cs = CRITERIA[item.kind];
  return `You review learning material for a 7-year-old girl in Grade 1 (Chinese 人教版 curriculum), as her parent would. Below is ${WHAT[item.kind]}.
---
${item.show}
---
Answer each question yes (true) or no (false), strictly: answer no if any part fails.
${cs.map((c) => `${c.id}: ${c.en}`).join('\n')}
Return ONLY JSON: {${cs.map((c) => `"${c.id}":{"ok":true,"why":"one short reason"}`).join(',')}}`;
};

const boolOf = (v: unknown): boolean | null => (v === true || v === 'true' ? true : v === false || v === 'false' ? false : null);

export const parseJudge = (item: LabelItem, raw: string): Verdict[] => {
  const reply = (() => { try { return extractJson(raw) as Record<string, { ok?: unknown; why?: unknown } | undefined>; } catch { return {}; } })();
  return CRITERIA[item.kind].map((c) => {
    const r = reply[c.id];
    return { item: item.id, criterion: c.id, answer: boolOf(r?.ok), why: typeof r?.why === 'string' ? r.why : '' };
  });
};

type Tally = { agree: number; total: number; rate: number };
export type Agreement = {
  overall: Tally; byCriterion: Record<string, Tally>; usable: boolean;
  disagreements: { item: string; criterion: string; parent: boolean; judge: boolean; why: string }[];
};

const tally = (pairs: readonly { same: boolean }[]): Tally => {
  const agree = pairs.filter((p) => p.same).length;
  return { agree, total: pairs.length, rate: pairs.length ? agree / pairs.length : 0 };
};

export const agreement = (labels: readonly Label[], verdicts: readonly Verdict[]): Agreement => {
  const both = labels.flatMap((l) => {
    const v = verdicts.find((x) => x.item === l.item && x.criterion === l.criterion);
    return l.answer === null || !v || v.answer === null ? [] : [{ ...l, parent: l.answer, judge: v.answer, why: v.why, same: l.answer === v.answer }];
  });
  const overall = tally(both);
  const byCriterion = Object.fromEntries([...Map.groupBy(both, (b) => b.criterion)].map(([c, xs]) => [c, tally(xs)]));
  return {
    overall, byCriterion, usable: overall.total >= MIN_CELLS && overall.rate >= AGREEMENT_GATE,
    disagreements: both.filter((b) => !b.same).map(({ item, criterion, parent, judge, why }) => ({ item, criterion, parent, judge, why })),
  };
};
