import { spokenNumbers } from './spoken';
import { numberReply, type EngineEvent, type TalkLanguage } from './teach';

const normalEcho = (text: string) => spokenNumbers(text.normalize('NFKC')).toLowerCase()
  .replace(/[零〇一二两三四五六七八九十百]+/g, part => String(numberReply(part) ?? part))
  .replace(/[\p{P}\p{Z}\s]/gu, '');
export const isReadEcho = (text: string, line: string) => Boolean(line && normalEcho(text) === normalEcho(line));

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
