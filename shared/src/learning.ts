import type { Subject } from './types';
import type { KnowledgeGrade, KnowledgeSemester, KnowledgeTerm } from './grades/terms';

export {
  DEFAULT_KNOWLEDGE_GRADE,
  DEFAULT_KNOWLEDGE_SEMESTER,
  DEFAULT_KNOWLEDGE_TERM,
  formatKnowledgeTerm,
  KNOWLEDGE_GRADES,
  KNOWLEDGE_SEMESTERS,
  KNOWLEDGE_SEMESTER_VALUES,
  KNOWLEDGE_TERMS,
  matchingKnowledgeTerms,
  splitKnowledgeTerm,
  type KnowledgeGrade,
  type KnowledgeSemester,
  type KnowledgeSemesterFilter,
  type KnowledgeTerm,
} from './grades/terms';

export const FOLLOWUP_OFF_MESSAGE = '先把作业写完，再来检查吧。';

export const LEARNING_STATES = ['unknown', 'review', 'learned'] as const;
export const NOTE_LIMITS = { topic: 5000, note: 10000, pitfalls: 5000 } as const;

export type Knowledge = {
  id?: number; learnedOn?: string; pitfalls?: string;
  grade?: KnowledgeGrade; semester?: KnowledgeSemester; term?: KnowledgeTerm;
  subject: Subject; topic: string; note: string; state: typeof LEARNING_STATES[number];
};
export type Entry = Knowledge & {
  id: number; learnedOn: string; pitfalls: string;
  grade: KnowledgeGrade; semester: KnowledgeSemester; term: KnowledgeTerm; updated: number;
};

// D71: n is the position (1…N); label is the paper's number ("3", "2(2)").
// D66: one photo = every complete question on it. The page and the voice model get no answer key (KeyedLesson is server-only).
export type LessonQuestion = {
  n: number; label?: string; sentence: string; keywords: { word: string; meaning: string }[];
  meaning: string; prompt: string; options: string[];
  parts?: { id: string; text: string; from?: string }[]; // who / happens / asks; server copy, held from the page until the talk is done
  figure?: import('./figure').FigureInfo; // figure.extract (page only: the voice model never gets it)
};
export type StudyPoint = { text: string; explain: string };
export type Lesson = {
  id: string; subject: Subject; questions: LessonQuestion[];
  skipped?: string[]; // paper labels of questions that could not be shown
  points?: StudyPoint[]; // F4: the page's knowledge boxes, taught before the question
};
export type Turn = { question: string; reply: string };
