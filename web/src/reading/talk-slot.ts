import type { CheckMic } from '../check/check-mic';
import type { TalkMic } from '../voice/talk-mic';

export type TalkSlot = { n: number; opened: number; mic?: CheckMic; talkMic?: TalkMic };

export const nextTalk = (n: number, opened: number, mic?: CheckMic, talkMic?: TalkMic): TalkSlot =>
  ({ n, opened: opened + 1, mic, talkMic });
