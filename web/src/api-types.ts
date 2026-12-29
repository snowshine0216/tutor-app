// Request types of the parent's own questions (T157) and of worksheet photos (T158).
import type { Subject as SheetSubject } from '@tutor/shared';

export type AddedKind = 'wrong' | 'right' | 'saved';
export type AddedQuestion = {
  id: string; kind: AddedKind; subject: SheetSubject; day: string;
  question: string; student: string; correct: string; err: string; topics: number[];
};
export type PracticePhoto = { attempt: string } | { file: string } | { image: string };
