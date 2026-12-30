import type { CheckTalkReply } from '@tutor/shared';
import { leaveCheckTalk, sendCheckEvent, startCheckTalk } from './check-api';
import { beginCheckMic, type CheckMic, type MicEvent } from './check-mic';
import { createTalkController, initialTalkView as blankView, type TalkCallbacks, type TalkView } from './talk-controller';

export type TalkTarget = Parameters<typeof startCheckTalk>[0];
export type { TalkCallbacks, TalkView };
const PREPARING = '喵老师正在备课…';
export const initialTalkView: TalkView = blankView(PREPARING);

const waitForPlan = async (target: TalkTarget, signal: AbortSignal): Promise<CheckTalkReply> => {
  while (!signal.aborted) {
    const result = await startCheckTalk(target, signal);
    if (result.kind !== 'preparing') return result;
    await new Promise(resolve => setTimeout(resolve, 750));
  }
  throw signal.reason;
};

export const createCheckController = (target: TalkTarget, run: Parameters<typeof createTalkController>[1]) =>
  createTalkController<import('@tutor/shared').CheckTalkEvent>({
    start: (signal) => waitForPlan(target, signal),
    send: (event, session, signal) => sendCheckEvent(target, event as Parameters<typeof sendCheckEvent>[1], session, signal),
    leave: (session) => leaveCheckTalk(target, session),
    bind: (mic: CheckMic, session: string, notify: (event: MicEvent) => void) => mic.connect(target, session, notify),
    openMic: beginCheckMic,
    preparing: PREPARING,
    startWaitMs: 120_000,
  }, run);
