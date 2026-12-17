// WebSocket edge to /ws/voice (see backend/src/voice/relay.ts for the protocol).
import type { RelayEvent } from './captions';

export type RelayMessage = RelayEvent & {
  sessionId?: string; message?: string; code?: string;
  view?: string; n?: number; failCount?: number; updated?: boolean; saved?: boolean; question?: string;
};

export const voiceUrl = (loc: { protocol: string; host: string }) =>
  `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}/ws/voice`;

// D70: a 拍照读题 chat names its reading, the question on screen, and auto-next mode when enabled.
export const voicePath = (reading?: string, q?: number, auto?: boolean) =>
  (reading ? `?reading=${encodeURIComponent(reading)}${q ? `&q=${q}` : ''}${auto ? '&auto=1' : ''}` : '');

export const parseRelay = (text: string): RelayMessage | null => {
  try {
    const m = JSON.parse(text) as unknown;
    return m && typeof m === 'object' && typeof (m as { type?: unknown }).type === 'string' ? (m as RelayMessage) : null;
  } catch { return null; }
};

export type VoiceSocket = { send: (m: object) => void; sendAudio: (frame: Int16Array) => void; close: () => void };
export type SocketHandlers = { message: (m: RelayMessage) => void; audio: (pcm: ArrayBuffer) => void; closed: () => void };

export const openVoiceSocket = (h: SocketHandlers, reading?: string, q?: number, auto?: boolean): VoiceSocket => {
  const ws = new WebSocket(voiceUrl(location) + voicePath(reading, q, auto));
  ws.binaryType = 'arraybuffer';
  ws.onmessage = (e) => {
    if (typeof e.data === 'string') { const m = parseRelay(e.data); if (m) h.message(m); }
    else h.audio(e.data as ArrayBuffer);
  };
  ws.onclose = () => h.closed();
  const open = () => ws.readyState === WebSocket.OPEN;
  return {
    send: (m) => { if (open()) ws.send(JSON.stringify(m)); },
    sendAudio: (frame) => { if (open()) ws.send(Int16Array.from(frame)); },
    close: () => ws.close(),
  };
};
