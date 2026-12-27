import { homeworkAttempts, homeworkOccurrences, itemStatus, type GradedItem } from '@tutor/shared';
import type { GradeResult } from '../brain/grade';

export const needsTalk = (it: GradedItem) => ['wrong', 'blank'].includes(itemStatus(it));

const publicItem = (it: GradedItem, marked: boolean) => {
  const { n, occ, part, question, options, student_answer, read_confidence, is_correct, skill, verified, suspect, figure } = it;
  const right = marked && itemStatus(it) === 'right';
  return {
    n, occ, part, question, options, student_answer, read_confidence, skill, verified, suspect, figure,
    is_correct: marked && is_correct,
    ...(right ? { correct_answer: it.correct_answer } : {}),
    ...(it.check?.kind === 'match' ? { matching: true } : {}),
  };
};

export const publicCheck = (sheet: GradeResult, checkId: string, marked: boolean) => {
  const { worksheetId, subject, title, skipped, model, cached, rightOptions } = sheet;
  return {
    checkId, worksheetId, subject, title, skipped, model, cached, rightOptions,
    items: sheet.items.map(it => publicItem(it, marked)),
    ...(!sheet.items.length ? { points: sheet.points } : {}),
    ...(marked ? {
      attempts: homeworkAttempts(sheet).map(it => ({ ...it, correct: '' })),
      occurrences: homeworkOccurrences(sheet),
    } : {}),
  };
};
