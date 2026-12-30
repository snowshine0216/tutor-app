import type { Lesson, LessonQuestion } from '@tutor/shared';

type PublicQuestion = Pick<LessonQuestion, 'n' | 'label' | 'sentence' | 'keywords' | 'prompt' | 'options' | 'figure'>;
type PublicLesson = Pick<Lesson, 'id' | 'subject' | 'points' | 'skipped'> & { questions: PublicQuestion[] };

const textQuestion = ({ n, label, sentence, keywords, meaning, prompt, options, parts }: LessonQuestion) =>
  ({ n, label, sentence, keywords: keywords?.map(({ word, meaning }) => ({ word, meaning })), meaning, prompt, options, parts });

const pageQuestion = (q: LessonQuestion): PublicQuestion => {
  const { n, label, sentence, keywords, prompt, options } = textQuestion(q);
  return { n, label, sentence, keywords, prompt, options, figure: q.figure };
};

const project = <T>({ id, subject, points, questions }: Lesson, pick: (q: LessonQuestion) => T) =>
  ({ id, subject, points: points?.map(({ text, explain }) => ({ text, explain })), questions: questions.map(pick) });

export const publicLesson = (lesson: Lesson): PublicLesson =>
  ({ ...project(lesson, pageQuestion), ...(lesson.skipped?.length ? { skipped: lesson.skipped } : {}) });
export const textLesson = (lesson: Lesson) => project(lesson, textQuestion);
