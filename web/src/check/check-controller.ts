import { SILENCE_PROMPT_MS, type CheckTalkReply, type CheckTalkEvent, type CheckTurn } from '@tutor/shared';
import type { Tutor } from '../tutor';
import { timedSignal } from '../request-timeout';
import { leaveCheckTalk, sendCheckEvent, startCheckTalk } from './check-api';
import { silenceClock } from './silence';
import { beginCheckMic, isReadEcho, type CheckMic, type MicEvent } from './check-mic';

export type TalkTarget = Parameters<typeof startCheckTalk>[0];
type Request = (signal: AbortSignal) => Promise<CheckTalkReply>;
export type TalkCallbacks = { answer: (text: string) => void; written: (reply: Extract<CheckTalkReply, { kind: 'written' }>) => void };
export type TalkView = { turn?: CheckTurn; message: string; micMessage?: string; busy: boolean; retry: boolean };
const PREPARING = '喵老师正在备课…';
const NETWORK_ERROR = '刚才没连上。再试一次吧。';
export const initialTalkView: TalkView = { message: PREPARING, busy: true, retry: false };

type State = { session?: string; pending?: AbortController; busy: boolean; turn?: CheckTurn; reading?: CheckTurn; voice: VoiceState };
type VoiceState = { mic?: CheckMic; bound?: string; line: string; hearing: boolean; held?: CheckTurn; spoken?: CheckTurn; again?: boolean; queued: string[] };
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

const stopMic = (voice: VoiceState) => {
  voice.mic?.close();
  Object.assign(voice, { mic: undefined, bound: undefined, line: '', hearing: false, held: undefined, spoken: undefined, queued: [] });
};

const speakTurn = (state: State, run: Runtime, clock: Clock, result: CheckTurn) => {
  const line = result.lines.at(-1);
  Object.assign(state.voice, { held: undefined, again: state.voice.spoken === result, spoken: result });
  if (!line) return;
  state.voice.line = line.text;
  state.reading = result;
  run.say(line.text, {
    speak: true, lang: line.language,
    onSettled: () => {
      if (state.reading !== result) return;
      state.reading = undefined;
      if (!result.ended && !result.wait && !state.voice.hearing) clock.arm(!document.hidden);
    },
  });
};

const renderTurn = (state: State, run: Runtime, clock: Clock, result: CheckTurn) => {
  state.turn = result;
  run.update({ turn: result });
  if (result.answer !== undefined) run.answer(result.answer);
  if (state.voice.hearing) state.voice.held = result; // said when the sound turns out to be no reply
  else if (!state.voice.queued.length) speakTurn(state, run, clock, result);
};

const receive = (state: State, run: Runtime, clock: Clock, bind: (session: string) => void) => (result: CheckTalkReply) => {
  run.update({ message: '' });
  if (result.kind === 'turn' && !result.ended) {
    state.session = result.session;
    bind(result.session);
    return renderTurn(state, run, clock, result);
  }
  state.session = undefined;
  stopMic(state.voice);
  run.update({ micMessage: '' });
  if (result.kind === 'turn') return renderTurn(state, run, clock, result);
  if (result.kind === 'written') return run.written(result);
  if (result.kind === 'revealed') {
    run.answer(result.answer);
    return run.update({ message: '答案在题目下面。', turn: undefined });
  }
  if (result.kind !== 'preparing') run.update({ turn: undefined, message: result.message, retry: result.kind === 'expired' });
};

const request = (state: State, run: Runtime, interrupt: () => void, received: (reply: CheckTalkReply) => void, idle: () => void) =>
  async (work: Request, waitMs: number) => {
  interrupt();
  state.pending?.abort();
  const owner = state.pending = new AbortController();
  const { signal, clear } = timedSignal(waitMs, owner.signal);
  state.busy = true; run.update({ busy: true, retry: false });
  try {
    const result = await work(signal);
    if (!owner.signal.aborted) received(result);
  } catch {
    if (owner.signal.aborted) return;
    if (!state.session) stopMic(state.voice); // nobody to listen for
    run.update({ message: NETWORK_ERROR, retry: true });
  } finally {
    clear();
    if (!owner.signal.aborted) { state.busy = false; run.update({ busy: false }); idle(); }
  }
};

const sendEvent = (state: State, run: Runtime, target: TalkTarget, send: ReturnType<typeof request>, interrupt: () => void) =>
  (event: CheckTalkEvent) => {
    const { session } = state;
    const immediate = event.type === 'reveal_answer' || event.type === 'stop';
    if ((!session || state.busy) && !immediate) return;
    Object.assign(state.voice, { hearing: false, held: undefined }); // a tap, typed or heard reply is her turn
    if (immediate) { stopMic(state.voice); run.update({ micMessage: '' }); }
    if (!session && event.type === 'stop') {
      interrupt(); state.pending?.abort(); state.busy = false;
      run.update({ busy: false, retry: true, turn: undefined, message: '好呀，我们先讲到这里。' });
      return;
    }
    void send(signal => sendCheckEvent(target, event, session, signal), 20_000);
  };

// A sound cuts her line off. The line is kept once, in case the sound brings no reply.
const cutOff = (state: State, interrupt: () => void) => () => {
  if (state.reading && !state.voice.again) state.voice.held = state.reading;
  interrupt();
};

const echoed = (voice: VoiceState, text: string) => {
  if (!isReadEcho(text, voice.line)) return false;
  if (voice.held === voice.spoken) voice.held = undefined; // the mic heard the line itself
  return true;
};

const MIC_MESSAGE = { ready: '正在听你说…', unheard: '刚才没听清，请再说一次。', closed: '可以在下面写下你的想法。', unavailable: '可以在下面写下你的想法。' };

const micEvents = (voice: VoiceState, run: Runtime, heard: () => void, flush: () => void, rearm: () => void) => (event: MicEvent) => {
  voice.hearing = event.type === 'speechStarted';
  if (event.type === 'speechStarted') return heard();
  if (event.type === 'transcript' && !echoed(voice, event.text)) {
    voice.queued.push(event.text);
    run.update({ micMessage: MIC_MESSAGE.ready });
    return flush();
  }
  if (event.type in MIC_MESSAGE) run.update({ micMessage: MIC_MESSAGE[event.type as keyof typeof MIC_MESSAGE] });
  if (event.type !== 'ready') rearm();
};

const bindMic = (voice: VoiceState, target: TalkTarget, onEvent: (event: MicEvent) => void) => (session: string) => {
  const mic = voice.mic;
  if (!mic || voice.bound === session) return;
  voice.bound = session;
  mic.connect(target, session, event => { if (voice.mic === mic) onEvent(event); });
};

const lifecycle = (state: State, run: Runtime, target: TalkTarget, call: ReturnType<typeof request>, interrupt: () => void) => ({
  start: (mic?: CheckMic) => {
    state.turn = undefined;
    if (state.voice.bound) mic?.close();
    else {
      stopMic(state.voice);
      state.voice.mic = mic;
    }
    run.answer(''); // a new talk starts with the answer hidden again
    run.update({ message: PREPARING, turn: undefined, micMessage: '' });
    void call(signal => waitForPlan(target, signal), 120_000);
  },
  leave: () => {
    interrupt();
    stopMic(state.voice);
    state.pending?.abort();
    if (state.session) leaveCheckTalk(target, state.session);
  },
});

const resume = (state: State, run: Runtime, clock: Clock) => () => {
  const { session, turn, busy, reading, voice } = state;
  if (voice.held) return speakTurn(state, run, clock, voice.held);
  if (session && turn && !turn.ended && !turn.wait && !busy && !reading && !voice.queued.length) {
    clock.arm(!document.hidden);
  }
};

export const createCheckController = (target: TalkTarget, run: Runtime) => {
  const state: State = { busy: true, voice: { line: '', hearing: false, queued: [] } };
  const clock = silenceClock(() => send({ type: 'silence', elapsedMs: SILENCE_PROMPT_MS }));
  const interrupt = () => { clock.cancel(); state.reading = undefined; run.stopSpeech(); };
  const flush = () => {
    if (state.busy || !state.session) return;
    const text = state.voice.queued.shift();
    if (text) send({ type: 'child', text });
  };
  const bind = bindMic(state.voice, target, micEvents(state.voice, run, cutOff(state, interrupt), flush, resume(state, run, clock)));
  const call = request(state, run, interrupt, receive(state, run, clock, bind), flush);
  const send = sendEvent(state, run, target, call, interrupt);
  const talk = lifecycle(state, run, target, call, interrupt);
  const restart = () => talk.start(state.voice.bound ? undefined : beginCheckMic());
  return { ...talk, restart, send, interrupt, visibility: () => clock.visible(!document.hidden) };
};
