import type { UnderstandTalkEvent } from '@tutor/shared';
import type { CheckMic, MicEvent } from '../check/check-mic';
import type { TalkMic } from '../voice/talk-mic';
import { openUnderstandMic } from './understand-open-mic';
import { createTalkController } from '../check/talk-controller';
import { useTalkSession } from '../check/useCheckTalk';
import { leaveUnderstandTalk, sendUnderstandEvent, startUnderstandTalk, type UnderstandTarget } from './understand-api';

const PREPARING = '喵老师在看这道题…';

const understandTalkPorts = (target: UnderstandTarget, _mic?: CheckMic) => ({
  start: (signal: AbortSignal) => startUnderstandTalk(target, signal),
  send: (event: UnderstandTalkEvent, session: string | undefined, signal: AbortSignal) => sendUnderstandEvent(target, event, session, signal),
  leave: (session: string) => leaveUnderstandTalk(target, session),
  bind: (opened: CheckMic, session: string, notify: (event: MicEvent) => void) => opened.connect(target, session, notify),
  openMic: openUnderstandMic,
  preparing: PREPARING,
  startWaitMs: 20_000,
  messageIds: true,
});

export const useUnderstandTalk = (target: UnderstandTarget, mic?: CheckMic, talkMic?: TalkMic) =>
  useTalkSession((run) => createTalkController<UnderstandTalkEvent>(understandTalkPorts(target, mic), run), `${target.id}:${target.n}`, PREPARING, mic, talkMic);
