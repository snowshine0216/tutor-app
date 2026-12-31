import type { KeyWord } from './words';
import type { MeaningPart } from './parts';

type UnderstandSubject = 'math' | 'english' | 'chinese';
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

export type UnderstandMessage = {
  role: 'tutor' | 'child';
  text: string;
  language?: UnderstandLanguage;
};

export type UnderstandEvent =
  | { type: 'child'; text: string; id?: string }
  | { type: 'dont_understand'; id?: string }
  | { type: 'repeat' }
  | { type: 'retry' }
  | { type: 'stop' }
  | { type: 'silence'; elapsedMs: number }
  | { type: 'tap'; part: string };

export type UnderstandState = {
  item: UnderstandItem;
  language: UnderstandLanguage;
  messages: readonly UnderstandMessage[];
  dontUnderstandCount: number;
  turns: number;
  lastChildMessage: string | null;
  lastNeed?: { mustGiveWholeMeaning: boolean; simplerExplanation: boolean } | null;
  lastReply: string;
  lastReplyLanguage: UnderstandLanguage;
  lastFailed: boolean;
  ended: boolean;
};

export const UNDERSTAND_SILENCE_MS = 8_000;
export const MAX_HER_TURNS = 40;
export const STOP_LINE = { zh: '好，我们先停在这里。', en: 'Okay, we can stop here.' } as const;
export const REST_LINE = { zh: '我们先休息一下，想看的时候再点「帮我读懂」。', en: 'Let us rest for now. Tap 帮我读懂 when you want to look again.' } as const;
