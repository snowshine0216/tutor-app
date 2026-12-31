import { openRelayVoice } from './relay-connection';
import { quietOutput } from './quiet';
import type { VoiceEvents, VoiceLog, VoiceProvider, VoiceSession } from './types';

const INSTRUCTIONS = '只转录用户的语音。不要回答、朗读或调用工具。';
const IDLE_MS = 120_000;
const PAUSE_MS = 4_000; // no new word for this long: the page may speak again

type Options = {
  provider: VoiceProvider;
  settings: { voice: string; speed: number };
  send: (message: object) => void;
  disconnect: () => void;
  usage: VoiceEvents['usage'];
  onTranscript?: (text: string) => void;
  onClose?: () => void;
  log: VoiceLog;
};
type State = { session?: VoiceSession; closed: boolean; timer?: ReturnType<typeof setTimeout>; talking?: ReturnType<typeof setTimeout> };

const lifetime = (state: State, opts: Options) => {
  const send = (message: object) => { if (!state.closed) opts.send(message); };
  const close = () => {
    if (state.closed) return;
    state.closed = true;
    clearTimeout(state.timer);
    clearTimeout(state.talking);
    opts.disconnect();
    opts.onClose?.();
    void state.session?.close().catch(() => opts.log('check recognition close failed'));
  };
  const renew = () => {
    clearTimeout(state.timer);
    state.timer = setTimeout(() => { send({ type: 'closed' }); close(); }, IDLE_MS).unref();
  };
  return { send, close, renew, unavailable: () => { send({ type: 'unavailable' }); close(); } };
};

type Lifetime = ReturnType<typeof lifetime>;

// Every started speech ends for the page, even when the provider repeats a reply, sends none or never finishes.
const speech = (state: State, io: Lifetime, log: VoiceLog) => {
  const settle = () => { clearTimeout(state.talking); state.talking = undefined; };
  const end = (why: string) => {
    if (!state.talking) return;
    settle();
    log('check speech ended', { why });
    io.send({ type: 'speechEnded' });
  };
  const listen = () => { settle(); state.talking = setTimeout(() => end('pause'), PAUSE_MS).unref(); };
  return { settle, end, listen, word: () => { if (state.talking) listen(); } };
};
type Speech = ReturnType<typeof speech>;

const transcriptListener = (state: State, io: Lifetime, talk: Speech, nextResponse: () => void, onTranscript?: (text: string) => void) => {
  const seen = new Set<string>();
  return (raw: string, id: string) => {
    if (state.closed || seen.has(id)) return;
    seen.add(id);
    nextResponse();
    io.renew();
    talk.settle();
    const text = raw.trim();
    const ok = Boolean(text && text.length <= 500);
    io.send(ok ? { type: 'transcript', text } : { type: 'unheard' });
    if (ok) onTranscript?.(text);
  };
};

const heard = (state: State, io: Lifetime, talk: Speech) => (text: string, final: boolean) => {
  if (final) return talk.end('no new reply');
  if (!state.closed && text.trim()) { io.renew(); talk.word(); }
};

const recognitionEvents = (state: State, io: Lifetime, talk: Speech, usage: VoiceEvents['usage'], onTranscript?: (text: string) => void) => {
  let cancelled = false;
  const nextResponse = () => { cancelled = false; };
  const cancel = () => {
    if (!state.session || cancelled) return;
    cancelled = true;
    state.session.interrupt();
  };
  return quietOutput(() => true, cancel, {
    speechStarted: () => { if (state.closed) return; io.renew(); talk.listen(); io.send({ type: 'speechStarted' }); },
    userText: heard(state, io, talk),
    transcript: transcriptListener(state, io, talk, nextResponse, onTranscript),
    asrFailed: () => { talk.settle(); io.send({ type: 'unheard' }); },
    usage: u => { nextResponse(); usage(u); }, // still record usage during the close handshake
    error: io.unavailable,
    closed: io.close,
  }, true);
};

export const recognition = (opts: Options) => {
  const state: State = { closed: false };
  const io = lifetime(state, opts);
  io.renew();
  void openRelayVoice(opts.provider, { instructions: INSTRUCTIONS, ...opts.settings }, recognitionEvents(state, io, speech(state, io, opts.log), opts.usage, opts.onTranscript), opts.log)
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
