// Pure learner summary (prototype renderParent): KPIs, accuracy by skill (weakest first), error types,
// recent mistakes, what to review first. Also the data behind the voice tool get_learner_summary.
import type { Attempt } from './attempts';
import { localDay } from './attempts';

export type SkillStat = { skill: string; subject: Attempt['subject']; n: number; ok: number; p: number };

const REVIEW_BELOW = 0.9;

const bySkill = (list: readonly Attempt[]): SkillStat[] =>
  [...Map.groupBy(list, (a) => a.skill || '—').entries()]
    .map(([skill, xs]) => {
      const ok = xs.filter((x) => x.right).length;
      return { skill, subject: xs[0].subject, n: xs.length, ok, p: ok / xs.length };
    })
    .sort((a, b) => a.p - b.p || b.n - a.n);

const errorCounts = (list: readonly Attempt[]) =>
  [...Map.groupBy(list.filter((a) => !a.right && a.err), (a) => a.err).entries()]
    .map(([err, xs]) => ({ err, count: xs.length }))
    .sort((a, b) => b.count - a.count);

const daysIn14 = (list: readonly Attempt[], today: Date) => {
  const from = localDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 13));
  return new Set(list.map((a) => a.day).filter((d) => d >= from)).size;
};

export const summarize = (list: readonly Attempt[], today: Date) => {
  const skills = bySkill(list);
  const right = list.filter((a) => a.right).length;
  return {
    total: list.length,
    accuracy: list.length ? right / list.length : null,
    days14: daysIn14(list, today),
    weakest: skills[0]?.skill ?? null,
    bySkill: skills,
    errors: errorCounts(list),
    recentMistakes: [...list].filter((a) => !a.right).sort((a, b) => b.ts - a.ts).slice(0, 6)
      .map(({ question, student, correct, skill, subject, day }) => ({ question, student, correct, skill, subject, day })),
    reviewFirst: skills.filter((s) => s.p < REVIEW_BELOW).slice(0, 3),
  };
};
export type LearnerSummary = ReturnType<typeof summarize>;
