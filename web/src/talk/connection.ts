// WebSocket transport shared by 帮我读懂 and 讲给我听.
import type { RelayEvent } from './captions';

type RelayMessage = RelayEvent & { text?: string };

const parseRelay = (text: string): RelayMessage | null => {
  try {
    const m = JSON.parse(text) as unknown;
    return m && typeof m === 'object' && typeof (m as { type?: unknown }).type === 'string' ? (m as RelayMessage) : null;
  } catch { return null; }
};

export type VoiceSocket = { send: (m: object) => void; sendAudio: (frame: Int16Array) => void; close: () => void };
export type SocketHandlers = { message: (m: RelayMessage) => void; audio: (pcm: ArrayBuffer) => void; closed: () => void };

export const openVoiceTransport = (url: string, h: SocketHandlers): VoiceSocket => {
  const ws = new WebSocket(url);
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
