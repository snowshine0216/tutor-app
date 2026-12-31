import type { CheckTalkReply } from '@tutor/shared';
import { timedSignal } from '../request-timeout';
import type { CheckMic } from './check-mic';
import { thinkOff, thinkOn, tutorSaid, type TalkBubble } from './talk-messages';

const NETWORK_ERROR = '刚才没连上。再试一次吧。';
type Work = (signal: AbortSignal) => Promise<CheckTalkReply>;
type CallState = { session?: string; pending?: AbortController; busy: boolean; turn?: unknown; messages: TalkBubble[] };
type CallRun = { update: (patch: { busy?: boolean; retry?: boolean; message?: string; turn?: undefined; micMessage?: string }) => void };

const failCall = (state: CallState, run: CallRun, show: (messages: TalkBubble[]) => void, stop: () => void, onFail?: () => void) => {
  if (!state.session) stop();
  else onFail?.();
  show(tutorSaid(state.messages, NETWORK_ERROR));
  run.update({ message: NETWORK_ERROR, retry: true });
};

const settleCall = (state: CallState, run: CallRun, show: (messages: TalkBubble[]) => void, idle: () => void, owner: AbortController, clear: () => void) => {
  clear();
  if (owner.signal.aborted) return;
  show(thinkOff(state.messages));
  state.busy = false;
  run.update({ busy: false });
  idle();
};

export const requestTalk = (state: CallState, run: CallRun, interrupt: () => void, received: (reply: CheckTalkReply) => void, idle: () => void, show: (messages: TalkBubble[]) => void, stop: () => void, onFail?: () => void) =>
  async (work: Work, waitMs: number) => {
    interrupt();
    state.pending?.abort();
    const owner = state.pending = new AbortController();
    const { signal, clear } = timedSignal(waitMs, owner.signal);
    state.busy = true; run.update({ busy: true, retry: false });
    if (state.turn) show(thinkOn(state.messages));
    try {
      const result = await work(signal);
      if (!owner.signal.aborted) received(result);
    } catch {
      if (!owner.signal.aborted) failCall(state, run, show, stop, onFail);
    } finally { settleCall(state, run, show, idle, owner, clear); }
  };

type LifeState = CallState & { voice: { bound?: string; mic?: CheckMic } };
type LifePorts = { preparing: string; startWaitMs: number; start: Work; leave: (session: string) => void };

const beginTalk = (state: LifeState, run: CallRun & { answer: (text: string) => void }, ports: LifePorts, call: ReturnType<typeof requestTalk>, show: (messages: TalkBubble[]) => void, stop: (keepTalkMic?: boolean) => void) =>
  (mic?: CheckMic, keepTalkMic = false) => {
    state.session = undefined;
    state.turn = undefined;
    if (state.voice.bound) mic?.close();
    else { stop(keepTalkMic); state.voice.mic = mic; }
    run.answer('');
    show([{ who: 'tutor', text: ports.preparing }]);
    run.update({ message: ports.preparing, turn: undefined, micMessage: '' });
    void call(signal => ports.start(signal), ports.startWaitMs);
  };

const leaveTalk = (state: LifeState, ports: LifePorts, interrupt: () => void, stop: () => void) => () => {
  interrupt();
  stop();
  state.pending?.abort();
  const session = state.session;
  state.session = undefined;
  if (session) ports.leave(session);
};

const SKIP_REOPEN_LABELS = new Set(['结束', '再试一次', '再讲一次']);
const isSkipReopenTarget = (target?: EventTarget | null) => {
  const label = (target as { closest?: (s: string) => { textContent?: string | null } | null } | null | undefined)
    ?.closest?.('button')?.textContent?.trim();
  return label !== undefined && SKIP_REOPEN_LABELS.has(label);
};

export const reopenMicOnAction = (
  active: boolean,
  mic: { status: () => string; resume: () => void; reopen: () => void } | undefined,
  target?: EventTarget | null,
) => {
  if (!active || !mic || document.hidden || isSkipReopenTarget(target)) return;
  if (mic.status() !== 'closed') return;
  mic.resume();
  mic.reopen();
};

export const talkLifecycle = (state: LifeState, run: CallRun & { answer: (text: string) => void }, ports: LifePorts, call: ReturnType<typeof requestTalk>, interrupt: () => void, show: (messages: TalkBubble[]) => void, stop: (keepTalkMic?: boolean) => void) => ({
  start: beginTalk(state, run, ports, call, show, stop),
  leave: leaveTalk(state, ports, interrupt, stop),
});
