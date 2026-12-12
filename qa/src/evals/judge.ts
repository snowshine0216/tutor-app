// Pure: the rubric judge of practice sets and explanations (T53b, docs/SPEC-qa.md Rule 2 and Rule 3.5). The judge
// comes from the other model family than the generator, answers the same yes/no criteria as the parent's labels, and
// may gate only once it agrees with the parent on enough labels, beyond chance, and catches the problems she marked.
// Raw agreement alone was fooled once (R31): the parent said yes to 83 of 88 cells, so a judge that always says yes
// would have scored 94 %; the live judge scored 84 %, kappa −0.08, and caught none of her 5 noes.
import { extractJson } from '../../../backend/src/brain/parse';
import type { BrainProviderId } from '../../../backend/src/brain/types';
import type { Label, LabelItem } from './labels';
import { CRITERIA } from './rubric';

export type Verdict = { item: string; criterion: string; answer: boolean | null; why: string };
export const AGREEMENT_GATE = 0.8;
export const MIN_CELLS = 20;
export const KAPPA_GATE = 0.4;
export const CATCH_GATE = 0.5;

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
  overall: Tally; byCriterion: Record<string, Tally>;
  /** What a judge that always says yes would agree; kappa is agreement beyond chance (null if the parent never varied). */
  alwaysYes: number; kappa: number | null; noesCaught: { caught: number; total: number };
  usable: boolean; blockers: string[];
  disagreements: { item: string; criterion: string; parent: boolean; judge: boolean; why: string }[];
};
type Pair = { parent: boolean; judge: boolean; same: boolean };

const tally = (pairs: readonly { same: boolean }[]): Tally => {
  const agree = pairs.filter((p) => p.same).length;
  return { agree, total: pairs.length, rate: pairs.length ? agree / pairs.length : 0 };
};

const kappaOf = (both: readonly Pair[], po: number): number | null => {
  const n = both.length;
  const py = both.filter((b) => b.parent).length;
  if (py === 0 || py === n) return null;
  const jy = both.filter((b) => b.judge).length;
  const pe = (py * jy + (n - py) * (n - jy)) / (n * n);
  return (po - pe) / (1 - pe);
};

type Coverage = { answered: number; labelled: number };

const blockersOf = (overall: Tally, kappa: number | null, noes: { caught: number; total: number }, cov: Coverage): string[] => [
  ...(cov.answered < cov.labelled ? [`the judge answered ${cov.answered} of ${cov.labelled} labelled cells`] : []),
  ...(overall.total < MIN_CELLS ? [`${overall.total} labelled cells < ${MIN_CELLS}`] : []),
  ...(overall.rate < AGREEMENT_GATE ? [`agreement ${(overall.rate * 100).toFixed(1)}% < ${AGREEMENT_GATE * 100}%`] : []),
  ...(kappa === null ? ['no kappa (the parent gave every cell the same answer)'] : kappa < KAPPA_GATE ? [`kappa ${kappa.toFixed(2)} < ${KAPPA_GATE}`] : []),
  ...(noes.total === 0 ? ['no parent noes to catch']
    : noes.caught / noes.total < CATCH_GATE ? [`caught ${noes.caught} of ${noes.total} parent noes (needs half)`] : []),
];

export const agreement = (labels: readonly Label[], verdicts: readonly Verdict[]): Agreement => {
  const both = labels.flatMap((l) => {
    const v = verdicts.find((x) => x.item === l.item && x.criterion === l.criterion);
    return l.answer === null || !v || v.answer === null ? [] : [{ ...l, parent: l.answer, judge: v.answer, why: v.why, same: l.answer === v.answer }];
  });
  const overall = tally(both);
  const byCriterion = Object.fromEntries([...Map.groupBy(both, (b) => b.criterion)].map(([c, xs]) => [c, tally(xs)]));
  const kappa = kappaOf(both, overall.rate);
  // P3 review #3: a cell the judge skipped is not caught, so skipping the hard noes cannot look perfect.
  const labelled = labels.filter((l) => l.answer !== null);
  const noesCaught = { caught: both.filter((b) => !b.parent && !b.judge).length, total: labelled.filter((l) => l.answer === false).length };
  const blockers = blockersOf(overall, kappa, noesCaught, { answered: both.length, labelled: labelled.length });
  return {
    overall, byCriterion, alwaysYes: both.length ? both.filter((b) => b.parent).length / both.length : 0, kappa, noesCaught,
    usable: blockers.length === 0, blockers,
    disagreements: both.filter((b) => !b.same).map(({ item, criterion, parent, judge, why }) => ({ item, criterion, parent, judge, why })),
  };
};
