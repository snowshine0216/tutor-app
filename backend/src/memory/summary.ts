// Pure learner summary (prototype renderParent): KPIs, accuracy by skill (weakest first), error types,
// recent mistakes, what to review first. Also the data behind the voice tool get_learner_summary.
import type { Attempt } from './attempts';
import { localDay } from './attempts';
import { occurrenceOf, profileOf, questionDigits, sameItem } from './question';
import { filterAttempts, type AttemptFilter } from './filter';

export type SkillStat = { knowledgeId?: number; skill: string; subject: Attempt['subject']; n: number; ok: number; p: number };

const REVIEW_BELOW = 0.9;

export { questionKey, sameQuestion } from './question';

// Checking the same sheet again must not count it twice: per sheet (photo hash) only its latest check counts,
// then per homework question the latest answer wins. Practice attempts are all real tries and stay.
const isHomework = (a: Attempt) => a.source === 'homework';

// A refreshed row keeps its check time in checkTs; without one, failCount > 1 means its check time is unknown.
const checkTimeOf = (a: Attempt): number | undefined =>
  a.checkTs ?? ((a.failCount ?? 1) === 1 ? a.ts : undefined);

const lastCheckOf = (list: readonly Attempt[]): Map<string, number> => {
  const pairs = list.filter((a) => isHomework(a) && a.worksheetId).flatMap((a) => {
    const time = checkTimeOf(a);
    return time === undefined ? [] : [[a.worksheetId as string, time] as const];
  });
  return new Map([...Map.groupBy(pairs, ([id]) => id)]
    .map(([id, xs]) => [id, Math.max(...xs.map(([, time]) => time))]));
};

const inLatestCheck = (last: ReadonlyMap<string, number>) => (a: Attempt): boolean => {
  if (!isHomework(a) || !a.worksheetId) return true;
  const check = last.get(a.worksheetId);
  return check === undefined || a.ts >= check;
};

// Newest first: keep an attempt unless a newer kept one is the same question (same subject).
const textOf = (a: Attempt) => a.originalQuestion ?? a.question;
const itemOf = (a: Attempt) => ({ text: textOf(a), figure: a.figure, profile: a.figure ? undefined : profileOf(textOf(a)) });
// Rows in different groups can never be the same item, so only rows of one group are compared.
const itemBucketKey = (a: Attempt): string => {
  const subj = a.originalSubject ?? a.subject;
  return a.figure ? `f|${subj}|${occurrenceOf(a.figure.key)}` : `t|${subj}|${questionDigits(textOf(a))}`;
};
const dedupBucket = (newestFirst: readonly Attempt[]): Attempt[] =>
  newestFirst.map((row) => ({ row, item: itemOf(row) }))
    .reduce<{ row: Attempt; item: ReturnType<typeof itemOf> }[]>((kept, x) => (kept.some((k) => sameItem(k.item, x.item)) ? kept : [...kept, x]), [])
    .map((x) => x.row);
const firstOfEachQuestion = (newestFirst: readonly Attempt[]): Attempt[] => {
  const keep = new Set([...Map.groupBy(newestFirst, itemBucketKey).values()].flatMap(dedupBucket));
  return newestFirst.filter((a) => keep.has(a));
};

const byLatestQuestion = (list: readonly Attempt[]): Attempt[] => {
  const keep = new Set(firstOfEachQuestion([...list].filter(isHomework).sort((a, b) => b.ts - a.ts)));
  return list.filter((a) => !isHomework(a) || keep.has(a));
};

export const latestHomework = (list: readonly Attempt[]): Attempt[] => {
  const last = lastCheckOf(list);
  return byLatestQuestion(list.filter(inLatestCheck(last))).filter(a => !a.deleted);
};


type Topics = (row: Attempt) => readonly { id: number; topic: string }[];

const bySkill = (list: readonly Attempt[], topics: Topics): SkillStat[] => {
  const groups = list.flatMap(row => {
    const links = topics(row);
    const labels = links.length ? links.map(k => ({ skill: k.topic, knowledgeId: k.id }))
      : [{ skill: row.skill || '—', knowledgeId: undefined }];
    return labels.map(label => ({ ...label, subject: row.subject, right: row.right }));
  });
  return [...Map.groupBy(groups, x => x.knowledgeId ?? x.subject + ':' + x.skill).values()]
    .map(xs => {
      const { skill, subject, knowledgeId } = xs[0];
      const ok = xs.filter(x => x.right).length;
      return { skill, subject, knowledgeId, n: xs.length, ok, p: ok / xs.length };
    })
    .sort((a, b) => a.p - b.p || b.n - a.n);
};

const errorCounts = (list: readonly Attempt[]) =>
  [...Map.groupBy(list.filter((a) => !a.right && a.err), (a) => a.err).entries()]
    .map(([err, xs]) => ({ err, count: xs.length }))
    .sort((a, b) => b.count - a.count);

const daysIn14 = (list: readonly Attempt[], today: Date) => {
  const from = localDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 13));
  return new Set(list.map((a) => a.day).filter((d) => d >= from)).size;
};

// De-duplicate first, then filter (D34): a sheet re-checked on a later day only counts on that later day.
export const summarize = (all: readonly Attempt[], today: Date, filter: AttemptFilter = {}, topics: Topics = () => []) => {
  const list = filterAttempts(latestHomework(all.filter((a) => a.added !== 'saved')), filter);
  const skills = bySkill(list, topics);
  const right = list.filter((a) => a.right).length;
  return {
    total: list.length,
    accuracy: list.length ? right / list.length : null,
    days14: daysIn14(list, today),
    weakest: skills[0]?.skill ?? null,
    bySkill: skills,
    historySkills: [...new Set(list.map(a => a.skill).filter(Boolean))],
    errors: errorCounts(list),
    recentMistakes: firstOfEachQuestion([...list].filter((a) => !a.right).sort((a, b) => b.ts - a.ts)).slice(0, 6)
      .map(({ question, student, correct, skill, subject, day }) => ({ question, student, correct, skill, subject, day })),
    reviewFirst: skills.filter((s) => s.p < REVIEW_BELOW).slice(0, 3),
  };
};
export type LearnerSummary = ReturnType<typeof summarize>;
