import type { KeyWord } from './words';
import type { MeaningPart } from './parts';

type UnderstandSubject = 'math' | 'english' | 'chinese';
export type UnderstandStep = 'words' | 'remember' | 'sentence' | 'hard' | 'check' | 'tell' | 'done' | 'stopped';
export type UnderstandLanguage = 'zh' | 'en';

export type UnderstandItem = {
  id: string;
  n: number;
  subject: UnderstandSubject;
  sentence: string;
  options: readonly string[];
  keywords: readonly KeyWord[];
  parts: readonly MeaningPart[];
  meaning: string;
  answer: string;
};

export type CompareResult =
  | { kind: 'parts'; present: readonly string[]; missing: readonly string[] }
  | { kind: 'unsure' };

export type UnderstandEvent =
  | { type: 'child'; text: string }
  | { type: 'tap'; part: string }
  | { type: 'repeat' }
  | { type: 'dont_understand' }
  | { type: 'silence'; elapsedMs: number }
  | { type: 'stop' }
  | { type: 'compared'; result: CompareResult }
  | { type: 'explained'; line: string | null };

export type UnderstandEffect =
  | { kind: 'say'; text: string; question: string; language: UnderstandLanguage }
  | { kind: 'compare'; text: string }
  | { kind: 'explain'; word: string }
  | { kind: 'wait' }
  | { kind: 'end'; reason: 'done' | 'stopped' };

export type UnderstandState = {
  item: UnderstandItem;
  step: UnderstandStep;
  language: UnderstandLanguage;
  wordIndex: number;
  forgotten: boolean;
  forgottenWords: readonly KeyWord[];
  hardRounds: number;
  misses: number;
  unsure: number;
  pendingCompare: boolean;
  pendingExplain: boolean;
  present: readonly string[];
  lastText: string;
  lastQuestion: string;
  told: boolean;
  silences: number;
  turns: number;
};

export type UnderstandOutput = { state: UnderstandState; effects: readonly UnderstandEffect[] };

export const UNDERSTAND_SILENCE_MS = 8_000;
export const MAX_HARD_ROUNDS = 3;
export const MAX_SENTENCE_MISSES = 3;
export const MAX_HER_TURNS = 40;
