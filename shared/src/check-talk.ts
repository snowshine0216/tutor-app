import type { EngineEvent, TalkLanguage } from './teach';

export type CheckTalkEvent = Exclude<EngineEvent, { type: 'note_looked_up' }>;
export type CheckTurn = {
  kind: 'turn';
  session: string;
  step: number;
  steps: number;
  question: string;
  lines: readonly { text: string; language: TalkLanguage }[];
  ended: boolean;
  wait: boolean;
  answer?: string;
  knowledgePoint?: string;
};
export type CheckTalkReply = CheckTurn | { kind: 'preparing' } |
  { kind: 'written'; answer: string; explanation: { explain_zh?: string; explain_en?: string; hint_zh?: string; hint_en?: string }; failed?: true } |
  { kind: 'expired' | 'unavailable'; message: string } | { kind: 'revealed'; answer: string };
