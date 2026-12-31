import { SILENCE_PROMPT_MS, type CheckTalkReply, type CheckTurn } from '@tutor/shared';
import type { Tutor } from '../tutor';
import type { TalkMic } from '../voice/talk-mic';
import { silenceClock } from './silence';
import { isReadEcho, type CheckMic, type MicEvent } from './check-mic';
import { childSaid, hearDrop, hearStart, hearText, saidByChild, type TalkBubble } from './talk-messages';
import { linesOf, receiveTurn } from './talk-receive';
import { handleMsgReply, isHerMessage, isTurnFailed, makeMsgRetry, reopenMicOnAction, requestTalk, stopWithoutSession, talkLifecycle, withMsgId, type MsgRetryState } from './talk-call';

type TalkEvent = { type: string; text?: string; elapsedMs?: number; part?: string; id?: string };
export type TalkCallbacks = { answer: (text: string) => void; written: (reply: Extract<CheckTalkReply, { kind: 'written' }>) => void };
export type TalkView = { turn?: CheckTurn; message: string; micMessage?: string; busy: boolean; retry: boolean; messages: TalkBubble[] };
type TalkPorts<E extends TalkEvent> = {
  start: (signal: AbortSignal) => Promise<CheckTalkReply>;
  send: (event: E, session: string | undefined, signal: AbortSignal) => Promise<CheckTalkReply>;
  leave: (session: string) => void;
  bind: (mic: CheckMic, session: string, notify: (event: MicEvent) => void) => void;
  openMic: () => CheckMic;
  preparing: string;
  startWaitMs: number;
  messageIds?: boolean;
};
export const initialTalkView = (preparing: string): TalkView => ({ message: preparing, busy: true, retry: false, messages: [{ who: 'tutor', text: preparing }] });

type State<E extends TalkEvent = TalkEvent> = MsgRetryState<E> & { pending?: AbortController; busy: boolean; stopping?: boolean; turn?: CheckTurn; reading?: CheckTurn; voice: VoiceState; messages: TalkBubble[] };
const show = (state: State, run: Runtime, messages: TalkBubble[]) => { state.messages = messages; run.update({ messages }); };
type VoiceState = { mic?: CheckMic; talkMic?: TalkMic; bound?: string; line: string; hearing: boolean; pttBusy?: boolean; held?: CheckTurn; spoken?: CheckTurn; again?: boolean; queued: string[] };
type Runtime = Pick<Tutor, 'say' | 'stopSpeech'> & TalkCallbacks & { pushToTalk?: boolean; update: (patch: Partial<TalkView>) => void };
type Clock = ReturnType<typeof silenceClock>;

type TalkMicMode = 'keep' | 'block' | 'retire';
const stopMic = (voice: VoiceState, mode: TalkMicMode = 'retire') => {
  voice.mic?.close();
  if (mode === 'block') voice.talkMic?.block();
  else if (mode === 'retire') { voice.talkMic?.retire(); voice.talkMic = undefined; }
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
      if (!result.ended && !result.wait && !isTurnFailed(result) && !state.voice.hearing) clock.arm(!document.hidden && !state.voice.pttBusy);
    },
  });
};

const renderTurn = <E extends TalkEvent>(state: State<E>, run: Runtime, clock: Clock, result: CheckTurn, resend?: () => void) => {
  state.turn = result;
  run.update({ turn: result });
  show(state, run, linesOf(state.messages, result.lines));
  if (result.answer !== undefined) run.answer(result.answer);
  if (resend && !result.ended) return resend();
  if (state.voice.hearing || state.voice.pttBusy) state.voice.held = result;
  else if (!state.voice.queued.length && !isTurnFailed(result)) speakTurn(state, run, clock, result);
};

const receive = <E extends TalkEvent>(state: State<E>, run: Runtime, clock: Clock, bind: (session: string) => void, onExpired: () => boolean, takePending: () => (() => void) | undefined) => {
  const base = receiveTurn({
    get messages() { return state.messages; }, get session() { return state.session; },
    set session(value) { state.session = value; }, show: m => show(state, run, m),
    update: patch => run.update(patch), answer: text => run.answer(text), written: reply => run.written(reply),
    stop: () => { state.stopping = false; stopMic(state.voice, 'retire'); }, bind,
    render: result => renderTurn(state, run, clock, result, takePending()),
  });
  return handleMsgReply(state, base, onExpired, () => run.update({ retry: true }));
};

const pauseForImmediate = (state: State, run: Runtime, hasSession: boolean) => {
  if (hasSession) { state.stopping = true; stopMic(state.voice, 'block'); }
  else stopMic(state.voice, 'retire');
  run.update({ micMessage: '' });
};

const sendEvent = <E extends TalkEvent>(state: State<E>, run: Runtime, ports: TalkPorts<E>, send: ReturnType<typeof requestTalk>, interrupt: () => void) =>
  (event: E, shown = false) => {
    const { session } = state;
    const immediate = event.type === 'reveal_answer' || event.type === 'stop';
    if ((!session || state.busy) && !immediate) return;
    const out = withMsgId(event, ports.messageIds);
    const track = Boolean(ports.messageIds && isHerMessage(out));
    if (track) state.last = { event: out, replied: false };
    state.activeId = track ? out.id : undefined;
    Object.assign(state.voice, { hearing: false, held: undefined });
    const said = saidByChild(out);
    if (said && !shown) show(state, run, childSaid(state.messages, said));
    if (immediate) pauseForImmediate(state, run, Boolean(session));
    if (!session && out.type === 'stop') return stopWithoutSession(state, run, (m) => show(state, run, m), interrupt);
    void send(signal => ports.send(out, session, signal), 20_000, Boolean(ports.messageIds && out.type === 'silence'));
  };

const cutOff = (state: State, interrupt: () => void) => () => {
  if (state.reading && !state.voice.again) state.voice.held = state.reading;
  interrupt();
};

const echoed = (voice: VoiceState, text: string) => {
  if (!isReadEcho(text, voice.line)) return false;
  if (voice.held === voice.spoken) voice.held = undefined;
  return true;
};

const MIC_MESSAGE = { ready: '正在听你说…', unheard: '刚才没听清，请再说一次。', closed: '可以在下面写下你的想法。', unavailable: '可以在下面写下你的想法。' };

const micEvents = (state: State, run: Runtime, heard: () => void, flush: () => void, rearm: () => void) => (event: MicEvent) => {
  const voice = state.voice;
  voice.hearing = event.type === 'speechStarted';
  if (event.type === 'speechStarted') { show(state, run, hearStart(state.messages)); return heard(); }
  if (event.type === 'transcript' && echoed(voice, event.text)) show(state, run, hearDrop(state.messages));
  if (event.type === 'transcript' && !echoed(voice, event.text)) {
    show(state, run, hearText(state.messages, event.text));
    voice.queued.push(event.text);
    run.update({ micMessage: MIC_MESSAGE.ready });
    return flush();
  }
  if (event.type === 'speechEnded' || event.type === 'unheard' || event.type === 'closed' || event.type === 'unavailable') show(state, run, hearDrop(state.messages));
  if (event.type in MIC_MESSAGE) run.update({ micMessage: MIC_MESSAGE[event.type as keyof typeof MIC_MESSAGE] });
  if (event.type !== 'ready') rearm();
};

const bindMic = <E extends TalkEvent>(voice: VoiceState, ports: TalkPorts<E>, onEvent: (event: MicEvent) => void) => (session: string) => {
  const mic = voice.mic;
  if (!mic || voice.bound === session) return;
  voice.bound = session;
  ports.bind(mic, session, event => { if (voice.mic === mic) onEvent(event); });
};

const resume = (state: State, run: Runtime, clock: Clock) => () => {
  const { session, turn, busy, reading, voice } = state;
  if (voice.held) return speakTurn(state, run, clock, voice.held);
  if (session && turn && !turn.ended && !turn.wait && !busy && !reading && !voice.queued.length) clock.arm(!document.hidden && !voice.pttBusy);
};

const pttHear = (state: State, run: Runtime, flush: () => void) => ({
  hearPttStart: () => show(state, run, hearStart(state.messages)),
  hearPttDrop: () => show(state, run, hearDrop(state.messages)),
  hearPttText: (text: string) => {
    state.voice.held = undefined;
    show(state, run, hearText(state.messages, text));
    state.voice.queued.push(text);
    flush();
  },
});

const assignTalkMic = (state: State, mic?: TalkMic) => {
  if (state.voice.talkMic && state.voice.talkMic !== mic) state.voice.talkMic.retire();
  state.voice.talkMic = mic;
  state.stopping = false;
};

const pttControls = (state: State, run: Runtime, clock: Clock, flush: () => void) => ({
  setTalkMic: (mic?: TalkMic) => assignTalkMic(state, mic),
  pauseSilence: () => {
    const reading = state.reading;
    state.voice.pttBusy = true; clock.visible(false); state.reading = undefined; run.stopSpeech();
    if (reading && !reading.ended && !reading.wait) clock.arm(false);
  },
  resumeSilence: () => {
    state.voice.pttBusy = false; clock.visible(!document.hidden);
    if (state.voice.held && !state.voice.queued.length) speakTurn(state, run, clock, state.voice.held);
  },
  ...pttHear(state, run, flush),
  visibility: () => { if (document.hidden) state.voice.talkMic?.close(); clock.visible(!document.hidden && !state.voice.pttBusy); },
  userAction: (target?: EventTarget | null) =>
    reopenMicOnAction(Boolean(run.pushToTalk && state.session && !state.stopping && !state.turn?.ended), state.voice.talkMic, target),
});

const restartTalk = (state: State, run: Runtime, ports: { openMic: () => CheckMic }, start: (mic?: CheckMic, keep?: boolean) => void) => () => {
  if (run.pushToTalk) { state.stopping = false; return start(undefined, true); }
  return start(state.voice.bound ? undefined : ports.openMic());
};

export const createTalkController = <E extends TalkEvent>(ports: TalkPorts<E>, run: Runtime) => {
  const state: State<E> = { busy: true, voice: { line: '', hearing: false, queued: [] }, messages: [] };
  const clock = silenceClock(() => send({ type: 'silence', elapsedMs: SILENCE_PROMPT_MS } as unknown as E));
  const interrupt = () => { clock.cancel(); state.reading = undefined; run.stopSpeech(); };
  const flush = () => {
    if (state.busy || !state.session) return;
    const text = state.voice.queued.shift();
    if (text) send({ type: 'child', text } as unknown as E, true);
  };
  const bind = bindMic(state.voice, ports, micEvents(state, run, cutOff(state, interrupt), flush, resume(state, run, clock)));
  const shown = (messages: TalkBubble[]) => show(state, run, messages);
  const onFail = () => { if (state.stopping) { state.stopping = false; state.voice.talkMic?.unblock(); } };
  const restart = restartTalk(state, run, ports, (...args) => talk.start(...args));
  const r = makeMsgRetry(state, ports.messageIds, () => Boolean(run.pushToTalk), (m: TalkMic) => assignTalkMic(state, m), (e, s) => send(e, s), restart);
  const call = requestTalk(state, run, interrupt, receive(state, run, clock, bind, r.onExpired, r.takePending), flush, shown, () => stopMic(state.voice, 'retire'), onFail);
  const send = sendEvent(state, run, ports, call, interrupt);
  const talk = talkLifecycle(state, run, ports, call, interrupt, shown, (keep) => stopMic(state.voice, keep ? 'keep' : 'retire'));
  return { ...talk, restart, retry: r.retry, send, interrupt, ...pttControls(state, run, clock, flush) };
};
