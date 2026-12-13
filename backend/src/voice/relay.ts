// /ws/voice relay: the browser speaks a tiny protocol, the relay owns the voice session.
// Browser → relay: binary = 16 kHz int16 mic audio; JSON = mute | unmute | interrupt | say | close.
//   + toolResult {callId, result}: the page's answer to a tool it runs (check_homework: photo → /api/grade).
// Relay → browser: binary = 24 kHz int16 audio; JSON = ready | userText | botText | speechStarted | audioDone | error | closed
//   + tool {name, callId} (a tool started) | toolDone {names} | show {view: sheet | practice | practiceMark, …}.
import { z } from 'zod';
import type { UsageRow } from '../usage/ledger';
import type { VoiceProvider, VoiceSession } from './types';
import { personaFor, type PersonaInput } from './persona';
import { voiceRow } from './usage';
import { toolResults, type ToolCall } from './seeduplex/events';
import { toolSpecsFor } from './tools/specs';
import { makeTools, type ToolDeps } from './tools/runner';

const clientMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('mute') }),
  z.object({ type: z.literal('unmute') }),
  z.object({ type: z.literal('interrupt') }),
  z.object({ type: z.literal('close') }),
  z.object({ type: z.literal('say'), text: z.string().trim().min(1).max(800) }),
  z.object({ type: z.literal('toolResult'), callId: z.string().min(1).max(200), result: z.unknown() }),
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
  tools?: Omit<ToolDeps, 'askBrowser' | 'show'>; // server side of the voice tools; without it no tools are declared
  toolTimeoutMs?: number; // how long the page may take to photograph the homework
};
export type Relay = { onBinary: (b: Buffer) => void; onText: (t: string) => void; onClose: () => Promise<void> };

type Pending = Map<string, (result: unknown) => void>;

const apply = (s: VoiceSession, m: ClientMessage, pending: Pending) => {
  switch (m.type) {
    case 'mute': return s.setMuted(true);
    case 'unmute': return s.setMuted(false);
    case 'interrupt': return s.interrupt();
    case 'say': return s.say(m.text);
    case 'close': return void s.close();
    case 'toolResult': { const done = pending.get(m.callId); pending.delete(m.callId); return done?.(m.result); }
  }
};

const NOOP: Relay = { onBinary: () => undefined, onText: () => undefined, onClose: async () => undefined };
const TOOL_TIMEOUT_MS = 5 * 60_000;

// Client-side tools: the page answers with toolResult; a timeout or the end of the session answers for it.
// One photo request at a time: a newer check_homework supersedes an older one, which is answered at once.
const browserAsker = (pending: Pending, timeoutMs: number) => (callId: string) => new Promise<unknown>((resolve) => {
  [...pending.entries()].forEach(([id, answer]) => { pending.delete(id); answer({ ok: false, reason: 'superseded' }); });
  const t = setTimeout(() => { pending.delete(callId); resolve({ ok: false, reason: 'timeout' }); }, timeoutMs);
  pending.set(callId, (r) => { clearTimeout(t); resolve(r); });
});

export const startRelay = async (d: RelayDeps): Promise<Relay> => {
  const { socket } = d;
  let sessionId: string | undefined;
  let session: VoiceSession;
  let closed = false;
  const pending: Pending = new Map();
  const tools = d.tools && makeTools({
    ...d.tools, askBrowser: browserAsker(pending, d.toolTimeoutMs ?? TOOL_TIMEOUT_MS), show: (m) => socket.sendJson(m),
  });

  const onToolCalls = (calls: ToolCall[]) => {
    if (!tools || closed) return; // the page has left: no paid tool calls, no new photo wait
    calls.forEach((c) => socket.sendJson({ type: 'tool', name: c.name, callId: c.callId }));
    void tools.run(calls).then((out) => {
      if (closed) return;
      session.sendRaw(toolResults(out));
      socket.sendJson({ type: 'toolDone', names: calls.map((c) => c.name), callIds: calls.map((c) => c.callId) });
    });
  };

  try {
    session = await d.provider.open(
      {
        instructions: personaFor(d.settings), voice: d.settings.voice, speed: d.settings.speed,
        ...(tools ? { tools: toolSpecsFor({ video: Boolean(d.tools?.video) }) } : {}),
      },
      {
        audio: (pcm) => socket.sendBinary(pcm),
        userText: (text, final) => socket.sendJson({ type: 'userText', text, final }),
        botText: (text, done) => socket.sendJson({ type: 'botText', text, done }),
        speechStarted: () => socket.sendJson({ type: 'speechStarted' }),
        audioDone: () => socket.sendJson({ type: 'audioDone' }),
        toolCalls: onToolCalls,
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
    onText: (t) => { const m = parseClientMessage(t); if (m) apply(session, m, pending); },
    onClose: () => {
      closed = true;
      [...pending.values()].forEach((answer) => answer({ ok: false, reason: 'closed' }));
      pending.clear();
      tools?.flush(); // homework confirmed in this conversation is saved now, as one check
      return session.close();
    },
  };
};
