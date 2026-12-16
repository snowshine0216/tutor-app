// The read-along order (pure): the page's knowledge boxes first, like a teacher (F4, D48); then for every question on the
// photo (D67): the question with its options, its key words, the whole sentence. q is the question's index in the lesson.
import type { Lesson, LessonQuestion } from '@tutor/shared';

export type ReadStep =
  | { kind: 'point'; text: string; explain: string }
  | { kind: 'question'; q: number }
  | { kind: 'word'; q: number; word: string; meaning: string }
  | { kind: 'meaning'; q: number };

// D71: the paper's number ("3", "2(2)"); n is only the position.
const norm = (label: string) => label.replace(/\s/g, '').replace(/（/g, '(').replace(/）/g, ')');
export const labelOf = (q: LessonQuestion): string => q.label ?? String(q.n);
const partOf = (label: string) => norm(label).match(/(\d+)\((\d+)\)/);

const wanted = (l: Lesson, focus: string): number => {
  const part = partOf(focus);
  const exact = part ? l.questions.findIndex((q) => norm(labelOf(q)) === `${part[1]}(${part[2]})`) : -1;
  if (exact >= 0) return exact;
  const n = focus.match(/\d+/)?.[0];
  return n ? l.questions.findIndex((q) => labelOf(q).match(/^\s*(\d+)/)?.[1] === n) : -1;
};

/** Question indexes, starting at the one she asked for (想看哪一题) and going round. */
export const focusOrder = (l: Lesson, focus: string): number[] => {
  const all = l.questions.map((_, i) => i);
  const at = wanted(l, focus);
  return at > 0 ? [...all.slice(at), ...all.slice(0, at)] : all;
};

export const readSteps = (l: Lesson, order: readonly number[] = l.questions.map((_, i) => i)): ReadStep[] => [
  ...(l.subject === 'math' ? [] : l.points ?? []).map((p) => ({ kind: 'point' as const, ...p })),
  ...order.flatMap((q): ReadStep[] => translated(l.questions[q], l.subject) ? [{ kind: 'question', q }] : [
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
export const translated = (q: LessonQuestion, subject?: Lesson['subject']) =>
  subject === 'math' && /[a-z]{2,}/i.test(q.sentence);

export const spokenQuestion = (q: LessonQuestion, subject?: Lesson['subject']): string =>
  translated(q, subject) ? q.meaning : [q.sentence, ...q.options.map(ended)].join(' ');

const spokenLabel = (label: string, english: boolean): string => {
  const part = partOf(label);
  if (part) return english ? `Question ${part[1]}, part ${part[2]}.` : `第 ${part[1]} 题第 ${part[2]} 小题。`;
  return english ? `Question ${label}.` : `第 ${label} 题。`;
};

/** D70: what the voice tutor says on 下一题 while the chat is live: the question's paper number (D71), then the question and its options. */
export const voiceNext = (q: LessonQuestion, english: boolean, subject?: Lesson['subject']): string =>
  `${spokenLabel(labelOf(q), english)}${english ? ' ' : ''}${spokenQuestion(q, subject)}`;
