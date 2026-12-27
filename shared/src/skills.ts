// Default grade skills re-exported from the active grade pack list.
import { GRADE_1 } from './grades/grade1';

export const SKILLS = GRADE_1.skills;

export const SUBJECT_LABELS: Record<string, readonly [zh: string, en: string]> = {
  math: ['数学', 'Math'], english: ['英语', 'English'], chinese: ['语文', 'Chinese'],
};

export const ERROR_LABELS: Record<string, readonly [zh: string, en: string]> = {
  careless: ['粗心', 'Careless'], concept: ['没弄懂', 'Concept'], reading: ['读题', 'Reading'],
  spelling: ['拼写', 'Spelling'], blank: ['没写', 'Blank'],
};
