import type { Lesson, LessonQuestion } from '@tutor/shared';

type PublicQuestion = Pick<LessonQuestion, 'n' | 'label' | 'sentence' | 'keywords' | 'meaning' | 'prompt' | 'options' | 'figure'>;
type PublicLesson = Pick<Lesson, 'id' | 'subject' | 'points' | 'skipped'> & { questions: PublicQuestion[] };

const textQuestion = ({ n, label, sentence, keywords, meaning, prompt, options }: LessonQuestion): PublicQuestion =>
  ({ n, label, sentence, keywords: keywords?.map(({ word, meaning }) => ({ word, meaning })), meaning, prompt, options });

const pageQuestion = (q: LessonQuestion): PublicQuestion => {
  const { n, label, sentence, keywords, meaning, prompt, options } = textQuestion(q);
  return { n, label, sentence, keywords, meaning, prompt, options, figure: q.figure };
};

const project = ({ id, subject, points, questions }: Lesson, pick: typeof textQuestion): PublicLesson =>
  ({ id, subject, points: points?.map(({ text, explain }) => ({ text, explain })), questions: questions.map(pick) });

export const publicLesson = (lesson: Lesson): PublicLesson =>
  ({ ...project(lesson, pageQuestion), ...(lesson.skipped?.length ? { skipped: lesson.skipped } : {}) });
export const textLesson = (lesson: Lesson) => project(lesson, textQuestion);
