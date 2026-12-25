// Test double: an in-memory VoiceProvider. say(text) answers with audio chunks, botText and usage.
import type { VoiceEvents, VoiceOpen, VoiceProvider, VoiceSession } from './types';
import type { VoiceUsage } from './seeduplex/events';

export const FAKE_USAGE: VoiceUsage = { inputText: 100, inputAudio: 0, cachedText: 0, cachedAudio: 0, outputText: 10, outputAudio: 50 };

export type FakeTurn = {
  text: string;
  started: () => void;
  audio: (chunk: Buffer) => void;
  done: () => void;
  usage: (u?: VoiceUsage) => void;
  error: (message: string) => void;
};

type FakeOptions = { fail?: string; silent?: boolean; pace?: (turn: FakeTurn) => void };

const makeTurn = (text: string, events: Partial<VoiceEvents>): FakeTurn => ({
  text,
  started: () => events.audioStarted?.(),
  audio: (chunk) => events.audio?.(chunk),
  done: () => { events.botText?.(text, true); events.audioDone?.(); },
  usage: (u = FAKE_USAGE) => events.usage?.(u),
  error: (message) => events.error?.(message),
});

const defaultSay = (text: string, events: Partial<VoiceEvents>, timers: Set<ReturnType<typeof setTimeout>>) => {
  const t = setTimeout(() => {
    timers.delete(t);
    const turn = makeTurn(text, events);
    turn.started();
    turn.audio(Buffer.alloc(480, 1));
    turn.audio(Buffer.alloc(480, 2));
    turn.done();
    turn.usage(FAKE_USAGE);
  }, 1);
  timers.add(t);
};

export const fakeVoice = (o: FakeOptions = {}) => {
  const state = { opened: [] as VoiceOpen[], said: [] as string[], raw: [] as object[], updates: [] as string[], audio: [] as Buffer[], muted: [] as boolean[], closed: 0, on: {} as Partial<VoiceEvents> };
  const makeSession = (events: Partial<VoiceEvents>): VoiceSession => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    return {
      sendAudio: (b) => { state.audio = [...state.audio, b]; },
      setMuted: (m) => { state.muted = [...state.muted, m]; },
      interrupt: () => { state.raw = [...state.raw, { type: 'response.cancel' }]; },
      say: (text) => {
        state.said = [...state.said, text];
        if (o.silent) return;
        if (o.pace) o.pace(makeTurn(text, events));
        else defaultSay(text, events, timers);
      },
      sendRaw: (ev) => { state.raw = [...state.raw, ev]; },
      updateInstructions: (instructions) => { state.updates = [...state.updates, instructions]; },
      sessionId: () => 'fake-session',
      close: async () => { timers.forEach(clearTimeout); timers.clear(); state.closed += 1; events.closed?.(); },
    };
  };
  const provider: VoiceProvider = {
    id: 'doubao', model: 'seeduplex-test',
    open: async (opts, listeners) => {
      if (o.fail) throw new Error(o.fail);
      state.opened = [...state.opened, opts];
      state.on = listeners;
      return makeSession(listeners);
    },
  };
  return { provider, ...state, get opened() { return state.opened; }, get said() { return state.said; }, get raw() { return state.raw; }, get updates() { return state.updates; }, get audio() { return state.audio; }, muted: () => state.muted, closed: () => state.closed, emit: () => state.on };
};
