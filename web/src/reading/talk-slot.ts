import type { CheckMic } from '../check/check-mic';

export type TalkSlot = { n: number; opened: number; mic?: CheckMic };

export const nextTalk = (n: number, opened: number, mic?: CheckMic): TalkSlot =>
  ({ n, opened: opened + 1, mic });
