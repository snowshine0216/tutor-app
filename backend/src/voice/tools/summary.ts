// get_learner_summary for the voice tutor (pure): what to review first and her latest mistakes.
import type { LearnerSummary } from '../../memory/summary';

const pct = (p: number | null) => (p === null ? null : Math.round(p * 100));

export const summaryForVoice = (s: LearnerSummary) => ({
  total: s.total,
  accuracy_percent: pct(s.accuracy),
  review_first: s.reviewFirst.map((x) => ({ skill: x.skill, subject: x.subject, accuracy_percent: pct(x.p), questions: x.n })),
  recent_mistakes: s.recentMistakes.slice(0, 5)
    .map((m) => ({ question: m.question, her_answer: m.student, correct_answer: m.correct, skill: m.skill })),
  next: s.total
    ? '挑 review_first 里的第一个知识点，或者最近的错题，问她要不要练一练（make_practice）。'
    : '还没有做题记录。可以问她要不要先检查今天的作业（check_homework）。',
});
