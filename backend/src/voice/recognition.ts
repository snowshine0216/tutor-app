import { openRelayVoice } from './relay-connection';
import { quietOutput } from './quiet';
import type { VoiceEvents, VoiceLog, VoiceProvider, VoiceSession } from './types';

const INSTRUCTIONS = '只转录用户的语音。不要回答、朗读或调用工具。';
const IDLE_MS = 120_000;

type Options = {
  provider: VoiceProvider;
  settings: { voice: string; speed: number };
  send: (message: object) => void;
  disconnect: () => void;
  usage: VoiceEvents['usage'];
  log: VoiceLog;
};
type State = { session?: VoiceSession; closed: boolean; timer?: ReturnType<typeof setTimeout> };

const lifetime = (state: State, opts: Options) => {
  const send = (message: object) => { if (!state.closed) opts.send(message); };
  const close = () => {
    if (state.closed) return;
    state.closed = true;
    clearTimeout(state.timer);
    opts.disconnect();
    void state.session?.close().catch(() => opts.log('check recognition close failed'));
  };
  const renew = () => {
    clearTimeout(state.timer);
    state.timer = setTimeout(() => { send({ type: 'closed' }); close(); }, IDLE_MS).unref();
  };
  return { send, close, renew, unavailable: () => { send({ type: 'unavailable' }); close(); } };
};

type Lifetime = ReturnType<typeof lifetime>;

const transcriptListener = (state: State, io: Lifetime, nextResponse: () => void) => {
  const seen = new Set<string>();
  return (raw: string, id: string) => {
    if (state.closed || seen.has(id)) return;
    seen.add(id);
    nextResponse();
    io.renew();
    const text = raw.trim();
    io.send(text && text.length <= 500 ? { type: 'transcript', text } : { type: 'unheard' });
  };
};

const recognitionEvents = (state: State, io: Lifetime, usage: VoiceEvents['usage']) => {
  let cancelled = false;
  const nextResponse = () => { cancelled = false; };
  const cancel = () => {
    if (!state.session || cancelled) return;
    cancelled = true;
    state.session.interrupt();
  };
  return quietOutput(() => true, cancel, {
    speechStarted: () => { if (!state.closed) io.renew(); io.send({ type: 'speechStarted' }); },
    userText: (text, final) => { if (!state.closed && !final && text.trim()) io.renew(); },
    transcript: transcriptListener(state, io, nextResponse),
    asrFailed: () => io.send({ type: 'unheard' }),
    usage: u => { nextResponse(); usage(u); }, // still record usage during the close handshake
    error: io.unavailable,
    closed: io.close,
  }, true);
};

export const recognition = (opts: Options) => {
  const state: State = { closed: false };
  const io = lifetime(state, opts);
  io.renew();
  void openRelayVoice(opts.provider, { instructions: INSTRUCTIONS, ...opts.settings }, recognitionEvents(state, io, opts.usage), opts.log)
    .then(async opened => {
      state.session = opened;
      if (state.closed) await opened.close();
      else io.send({ type: 'ready' });
    }).catch(io.unavailable);
  return {
    close: io.close,
    audio: (pcm: Buffer) => { if (!state.closed && pcm.length === 640) state.session?.sendAudio(pcm); },
  };
};
