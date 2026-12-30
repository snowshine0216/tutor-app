import type { UnderstandTalkEvent } from '@tutor/shared';
import type { CheckMic } from '../check/check-mic';
import { createTalkController } from '../check/talk-controller';
import { useTalkSession } from '../check/useCheckTalk';
import { leaveUnderstandTalk, sendUnderstandEvent, startUnderstandTalk, type UnderstandTarget } from './understand-api';

const PREPARING = '喵老师在看这道题…';

export const useUnderstandTalk = (target: UnderstandTarget, mic?: CheckMic) =>
  useTalkSession((run) => createTalkController<UnderstandTalkEvent>({
    start: (signal) => startUnderstandTalk(target, signal),
    send: (event, session, signal) => sendUnderstandEvent(target, event, session, signal),
    leave: (session) => leaveUnderstandTalk(target, session),
    bind: (opened, session, notify) => opened.connect(target, session, notify),
    openMic: () => mic ?? { close: () => undefined, connect: () => undefined },
    preparing: PREPARING,
    startWaitMs: 20_000,
  }, run), `${target.id}:${target.n}`, PREPARING, mic);
