import type { Subject } from './types';

export const LEARNING_STATES = ['unknown', 'review', 'learned'] as const;
export const NOTE_LIMITS = { topic: 5000, note: 10000, pitfalls: 5000 } as const;
export type Knowledge = {
  id?: number; learnedOn?: string; pitfalls?: string;
  subject: Subject; topic: string; note: string; state: typeof LEARNING_STATES[number];
};
export type Entry = Knowledge & { id: number; learnedOn: string; pitfalls: string; updated: number };

export type Lesson = {
  id: string; subject: Subject; sentence: string; keywords: { word: string; meaning: string }[];
  meaning: string; prompt: string; options: string[];
  points?: { text: string; explain: string }[]; // F4: the page's knowledge boxes, taught before the question
};
export type Turn = { question: string; reply: string };
