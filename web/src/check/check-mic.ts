import { numberReply, spokenNumbers } from '@tutor/shared';
import { openMic, setAudioSession, type Mic } from '../audio/mic';
import { openVoiceTransport, type VoiceSocket } from '../talk/connection';
type MicTarget = { checkId: string; item: number } | { id: string; n: number };

export type MicEvent =
  | { type: 'speechStarted' | 'speechEnded' | 'unheard' | 'closed' | 'unavailable' | 'ready' }
  | { type: 'transcript'; text: string };

const normal = (text: string) => spokenNumbers(text.normalize('NFKC')).toLowerCase()
  .replace(/[零〇一二两三四五六七八九十百]+/g, part => String(numberReply(part) ?? part))
  .replace(/[\p{P}\p{Z}\s]/gu, '');
export const isReadEcho = (text: string, line: string) => Boolean(line && normal(text) === normal(line));

const voiceEvent = (raw: { type: string; text?: string }): MicEvent | undefined => {
  if (raw.type === 'transcript' && typeof raw.text === 'string') return { type: 'transcript', text: raw.text };
  if (raw.type === 'speechStarted' || raw.type === 'speechEnded' || raw.type === 'unheard' || raw.type === 'closed' || raw.type === 'unavailable' || raw.type === 'ready') {
    return { type: raw.type };
  }
  return undefined;
};

const socketUrl = (target: MicTarget, session: string) => {
  const check = 'checkId' in target;
  const url = new URL(check ? '/ws/check-talk' : '/ws/read-understand', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  url.search = (check
    ? new URLSearchParams({ checkId: target.checkId, item: String(target.item), session })
    : new URLSearchParams({ id: target.id, n: String(target.n), session })).toString();
  return url.href;
};

const capture = (frame: (pcm: Int16Array) => void) => {
  const ctx = (() => {
    try { return new AudioContext(); }
    catch { return undefined; }
  })();
  if (!ctx) return { close: () => {}, mic: Promise.resolve(undefined) };
  setAudioSession('play-and-record');
  void ctx.resume().catch(() => undefined);
  return {
    close: () => { setAudioSession('playback'); void ctx.close().catch(() => undefined); },
    mic: openMic(ctx, frame, () => {}).catch(() => undefined),
  };
};

type CaptureState = { closed: boolean; ready: boolean; socket?: VoiceSocket; mic?: Mic };
type Notify = (event: MicEvent) => void;

const bindSocket = (state: CaptureState, url: string, close: () => void, notify: Notify) => {
  const finish = (type: 'closed' | 'unavailable') => {
    if (state.closed) return;
    close();
    notify({ type });
  };
  return openVoiceTransport(url, {
    message: raw => {
      const event = voiceEvent({ type: raw.type, text: 'text' in raw ? raw.text : undefined });
      if (state.closed || !event) return;
      if (event.type === 'closed' || event.type === 'unavailable') return finish(event.type);
      if (event.type === 'ready') state.ready = true;
      notify(event);
    },
    audio: () => {},
    closed: () => finish(state.ready ? 'closed' : 'unavailable'),
  });
};

const connectCapture = (state: CaptureState, opened: Promise<Mic | undefined>, close: () => void) =>
  (target: MicTarget, session: string, notify: Notify) => {
    const unavailable = () => { if (!state.closed) { close(); notify({ type: 'unavailable' }); } };
    void opened.then(mic => {
      if (state.closed) return;
      if (!mic) return unavailable();
      state.socket = bindSocket(state, socketUrl(target, session), close, notify);
    }).catch(unavailable);
  };

// Constructed by the button handler, so permission and audio setup begin in the user gesture.
export const beginCheckMic = () => {
  const state: CaptureState = { closed: false, ready: false };
  const input = capture(pcm => { if (state.ready) state.socket?.sendAudio(pcm); });
  const close = () => {
    if (state.closed) return;
    state.closed = true;
    state.mic?.stop();
    state.socket?.close();
    input.close();
  };
  const opened = input.mic.then(mic => {
    if (state.closed) mic?.stop();
    else state.mic = mic;
    return mic;
  });
  return { close, connect: connectCapture(state, opened, close) };
};
export type CheckMic = ReturnType<typeof beginCheckMic>;
