// The read-along order (pure): the page's knowledge boxes first, like a teacher (F4, D48); then for every question on the
// photo (D67): the question with its options, its key words, the whole sentence. q is the question's index in the lesson.
import type { Lesson, LessonQuestion } from '@tutor/shared';

export type ReadStep =
  | { kind: 'point'; text: string; explain: string }
  | { kind: 'question'; q: number }
  | { kind: 'word'; q: number; word: string; meaning: string }
  | { kind: 'meaning'; q: number };

const firstNumber = (s: string) => Number(s.match(/\d+/)?.[0] ?? NaN);

/** Question indexes, starting at the one she asked for (想看哪一题) and going round. */
export const focusOrder = (l: Lesson, focus: string): number[] => {
  const all = l.questions.map((_, i) => i);
  const at = l.questions.findIndex((q) => q.n === firstNumber(focus));
  return at > 0 ? [...all.slice(at), ...all.slice(0, at)] : all;
};

export const readSteps = (l: Lesson, order: readonly number[] = l.questions.map((_, i) => i)): ReadStep[] => [
  ...(l.points ?? []).map((p) => ({ kind: 'point' as const, ...p })),
  ...order.flatMap((q): ReadStep[] => [
    { kind: 'question', q },
    ...l.questions[q].keywords.map((k) => ({ kind: 'word' as const, q, ...k })),
    { kind: 'meaning', q },
  ]),
];

/** The step index of the next question after step `at`, or -1 when this is the last question. */
export const nextQuestion = (steps: readonly ReadStep[], at: number): number =>
  steps.findIndex((s, i) => i > at && s.kind === 'question');

/** The question shown with step `at`: a knowledge box shows the first question. */
export const questionOf = (steps: readonly ReadStep[], at: number): number => {
  const s = steps[at];
  if (s && s.kind !== 'point') return s.q;
  const first = steps.find((x) => x.kind !== 'point');
  return first ? first.q : 0;
};

const ended = (s: string) => (/[.?!。？！]$/.test(s) ? s : s + (/[A-Za-z]/.test(s) ? '.' : '。'));

/** What is read aloud when a question opens: the question, then every option in printed order. */
export const spokenQuestion = (q: LessonQuestion): string => [q.sentence, ...q.options.map(ended)].join(' ');

/** D70: what the voice tutor says on 下一题 while the chat is live: the question's number, then the question and its options. */
export const voiceNext = (q: LessonQuestion, english: boolean): string =>
  `${english ? `Question ${q.n}.` : `第 ${q.n} 题。`}${english ? ' ' : ''}${spokenQuestion(q)}`;
