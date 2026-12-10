// /ws/voice relay: the browser speaks a tiny protocol, the relay owns the voice session.
// Browser → relay: binary = 16 kHz int16 mic audio; JSON = mute | unmute | interrupt | say | close.
// Relay → browser: binary = 24 kHz int16 audio; JSON = ready | userText | botText | speechStarted | audioDone | error | closed.
import { z } from 'zod';
import type { UsageRow } from '../usage/ledger';
import type { VoiceProvider, VoiceSession } from './types';
import { personaFor, type PersonaInput } from './persona';
import { voiceRow } from './usage';

const clientMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('mute') }),
  z.object({ type: z.literal('unmute') }),
  z.object({ type: z.literal('interrupt') }),
  z.object({ type: z.literal('close') }),
  z.object({ type: z.literal('say'), text: z.string().trim().min(1).max(800) }),
]);
export type ClientMessage = z.infer<typeof clientMessage>;

export const parseClientMessage = (text: string): ClientMessage | null => {
  try { const r = clientMessage.safeParse(JSON.parse(text)); return r.success ? r.data : null; } catch { return null; }
};

export type BrowserSocket = { sendJson: (m: object) => void; sendBinary: (b: Buffer) => void; close: () => void };
export type RelayDeps = {
  socket: BrowserSocket; provider: VoiceProvider;
  settings: PersonaInput & { voice: string; speed: number };
  record: (r: UsageRow) => void; now: () => Date;
};
export type Relay = { onBinary: (b: Buffer) => void; onText: (t: string) => void; onClose: () => Promise<void> };

const apply = (s: VoiceSession, m: ClientMessage) => {
  switch (m.type) {
    case 'mute': return s.setMuted(true);
    case 'unmute': return s.setMuted(false);
    case 'interrupt': return s.interrupt();
    case 'say': return s.say(m.text);
    case 'close': return void s.close();
  }
};

const NOOP: Relay = { onBinary: () => undefined, onText: () => undefined, onClose: async () => undefined };

export const startRelay = async (d: RelayDeps): Promise<Relay> => {
  const { socket } = d;
  let sessionId: string | undefined;
  let session: VoiceSession;
  try {
    session = await d.provider.open(
      { instructions: personaFor(d.settings), voice: d.settings.voice, speed: d.settings.speed },
      {
        audio: (pcm) => socket.sendBinary(pcm),
        userText: (text, final) => socket.sendJson({ type: 'userText', text, final }),
        botText: (text, done) => socket.sendJson({ type: 'botText', text, done }),
        speechStarted: () => socket.sendJson({ type: 'speechStarted' }),
        audioDone: () => socket.sendJson({ type: 'audioDone' }),
        usage: (u) => d.record(voiceRow(u, { model: d.provider.model, purpose: 'voice', ref: sessionId, now: d.now() })),
        error: (message) => socket.sendJson({ type: 'error', message }),
        closed: () => socket.sendJson({ type: 'closed' }),
      },
    );
  } catch (e) {
    socket.sendJson({ type: 'error', message: (e as Error).message });
    socket.close();
    return NOOP;
  }
  sessionId = session.sessionId();
  socket.sendJson({ type: 'ready', sessionId });
  return {
    onBinary: (b) => session.sendAudio(b),
    onText: (t) => { const m = parseClientMessage(t); if (m) apply(session, m); },
    onClose: () => session.close(),
  };
};
