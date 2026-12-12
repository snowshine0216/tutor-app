import type { Subject } from './types';

export const LEARNING_STATES = ['unknown', 'review', 'learned'] as const;
export type Knowledge = {
  subject: Subject; topic: string; note: string; state: typeof LEARNING_STATES[number];
};
export type Entry = Knowledge & { updated: number };

export type Lesson = {
  id: string; subject: Subject; sentence: string; keywords: { word: string; meaning: string }[];
  meaning: string; prompt: string; options: string[];
};
export type Turn = { question: string; reply: string };
