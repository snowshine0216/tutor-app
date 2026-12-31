import type { CheckTalkReply } from '@tutor/shared';
import { openTalkMic, type TalkMic } from '../voice/talk-mic';
import { beginCheckMic, type CheckMic } from './check-mic';

export type Selection = {
  index: number; key: number; mic?: CheckMic; talkMic?: TalkMic;
  written?: Extract<CheckTalkReply, { kind: 'written' }>;
};

// Call this in the tap itself, never in a React state updater: an updater can run later or twice (T189).
export const openSelection = (old: Selection | undefined, index: number, pushToTalk: boolean): Selection => {
  old?.mic?.close();
  old?.talkMic?.retire();
  return {
    index, key: (old?.key ?? 0) + 1,
    ...(pushToTalk ? { talkMic: openTalkMic() } : { mic: beginCheckMic() }),
  };
};
