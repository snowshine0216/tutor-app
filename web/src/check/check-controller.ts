import { SILENCE_PROMPT_MS, type CheckTalkReply, type CheckTalkEvent, type CheckTurn } from '@tutor/shared';
import type { Tutor } from '../tutor';
import { timedSignal } from '../request-timeout';
import { leaveCheckTalk, sendCheckEvent, startCheckTalk } from './check-api';
import { silenceClock } from './silence';

export type TalkTarget = Parameters<typeof startCheckTalk>[0];
type Request = (signal: AbortSignal) => Promise<CheckTalkReply>;
export type TalkCallbacks = { answer: (text: string) => void; written: (reply: Extract<CheckTalkReply, { kind: 'written' }>) => void };
export type TalkView = { turn?: CheckTurn; message: string; busy: boolean; retry: boolean };
const PREPARING = '喵老师正在备课…';
const NETWORK_ERROR = '刚才没连上。再试一次吧。';
export const initialTalkView: TalkView = { message: PREPARING, busy: true, retry: false };

type State = { session?: string; pending?: AbortController; busy: boolean };
type Runtime = Pick<Tutor, 'say' | 'stopSpeech'> & TalkCallbacks & {
  update: (patch: Partial<TalkView>) => void;
};
type Clock = ReturnType<typeof silenceClock>;

const waitForPlan = async (target: TalkTarget, signal: AbortSignal): Promise<CheckTalkReply> => {
  while (!signal.aborted) {
    const result = await startCheckTalk(target, signal);
    if (result.kind !== 'preparing') return result;
    await new Promise(resolve => setTimeout(resolve, 750));
  }
  throw signal.reason;
};

const renderTurn = (run: Runtime, clock: Clock, result: CheckTurn) => {
  run.update({ turn: result });
  if (result.answer !== undefined) run.answer(result.answer);
  const line = result.lines.at(-1);
  if (!line) return;
  run.say(line.text, {
    speak: true, lang: line.language,
    onSettled: () => { if (!result.ended && !result.wait) clock.arm(!document.hidden); },
  });
};

const receive = (state: State, run: Runtime, clock: Clock, result: CheckTalkReply) => {
  run.update({ message: '' });
  if (result.kind === 'turn') {
    state.session = result.ended ? undefined : result.session;
    renderTurn(run, clock, result);
  } else if (result.kind === 'revealed') {
    run.answer(result.answer);
    run.update({ message: '答案在题目下面。', turn: undefined });
  } else if (result.kind === 'written') {
    run.written(result);
  } else if (result.kind === 'expired' || result.kind === 'unavailable') {
    state.session = undefined;
    run.update({ turn: undefined, message: result.message, retry: result.kind === 'expired' });
  }
};

const request = (state: State, run: Runtime, clock: Clock, interrupt: () => void) => async (work: Request, waitMs: number) => {
  interrupt();
  state.pending?.abort();
  const owner = state.pending = new AbortController();
  const { signal, clear } = timedSignal(waitMs, owner.signal);
  state.busy = true; run.update({ busy: true, retry: false });
  try {
    const result = await work(signal);
    if (!owner.signal.aborted) receive(state, run, clock, result);
  } catch {
    if (!owner.signal.aborted) run.update({ message: NETWORK_ERROR, retry: true });
  } finally {
    clear();
    if (!owner.signal.aborted) { state.busy = false; run.update({ busy: false }); }
  }
};

const sendEvent = (state: State, run: Runtime, target: TalkTarget, send: ReturnType<typeof request>, interrupt: () => void) =>
  (event: CheckTalkEvent) => {
    const { session } = state;
    const immediate = event.type === 'reveal_answer' || event.type === 'stop';
    if ((!session || state.busy) && !immediate) return;
    if (!session && event.type === 'stop') {
      interrupt(); state.pending?.abort(); state.busy = false;
      run.update({ busy: false, retry: false, turn: undefined, message: '好呀，我们先讲到这里。' });
      return;
    }
    void send(signal => sendCheckEvent(target, event, session, signal), 20_000);
  };

export const createCheckController = (target: TalkTarget, run: Runtime) => {
  const state: State = { busy: true };
  const clock = silenceClock(() => send({ type: 'silence', elapsedMs: SILENCE_PROMPT_MS }));
  const interrupt = () => { clock.cancel(); run.stopSpeech(); };
  const call = request(state, run, clock, interrupt);
  const send = sendEvent(state, run, target, call, interrupt);
  const start = () => {
    run.update({ message: PREPARING, turn: undefined });
    void call(signal => waitForPlan(target, signal), 120_000);
  };
  const leave = () => {
    interrupt();
    state.pending?.abort();
    if (state.session) leaveCheckTalk(target, state.session);
  };
  return { start, send, leave, interrupt, visibility: () => clock.visible(!document.hidden) };
};
