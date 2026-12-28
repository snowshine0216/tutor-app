// Seeduplex behind the VoiceProvider interface: session.create with the persona, paced mic audio, mute,
// barge-in, read-aloud, usage, the close handshake, and reconnect on 5xx (docs/vendor/doubao-seeduplex-must-read.md).
import type { VoiceEvents, VoiceOpen, VoiceProvider, VoiceSession } from '../types';
import { makePacer } from '../pacer';
import { connectSeeduplex, type SeeduplexConn } from './client';
import {
  SEEDUPLEX_MODEL, audioAppend, mute, responseCancel, sayText, sessionCreate, sessionUpdate, unmute, voiceUsage, type ServerEvent,
} from './events';

const OPEN_TIMEOUT_MS = 10_000;
const MAX_RECONNECTS = 3;
const USAGE_WAIT_MS = 8_000; // response.done (usage) arrives 4–5 s after a reply's audio (measured 2026-12-10)
const REPLYING = new Set<ServerEvent['kind']>(['audioStarted', 'audio', 'botText', 'botTextDone', 'audioDone']);

const errorCode = (ev: ServerEvent) => String(((ev.raw.error ?? {}) as Record<string, unknown>).code ?? '');
const isServerError = (code: string) => code.startsWith('5');

// Routes one server event to the listener callbacks (pure dispatch, no state).
const dispatch = (ev: ServerEvent, on: Partial<VoiceEvents>) => {
  switch (ev.kind) {
    case 'audioStarted': return on.audioStarted?.();
    case 'audio': return on.audio?.(ev.pcm);
    case 'userText': {
      const id = ev.raw.item_id ?? ev.raw.event_id;
      if (ev.final && typeof id === 'string' && id) on.transcript?.(ev.text, id);
      return on.userText?.(ev.text, ev.final);
    }
    case 'asrFailed': return on.asrFailed?.();
    case 'userSpeechStarted': return on.speechStarted?.();
    case 'botText': return on.botText?.(ev.text, false);
    case 'botTextDone': return on.botText?.(ev.text, true);
    case 'audioDone': return on.audioDone?.();
    case 'toolCalls': return on.toolCalls?.(ev.calls);
    case 'responseDone': return ev.usage ? on.usage?.(voiceUsage(ev.usage)) : undefined;
    default: return undefined;
  }
};

export const seeduplexProvider = (cfg: { apiKey: string; url?: string; openTimeoutMs?: number }): VoiceProvider => ({
  id: 'doubao',
  model: `seeduplex-${SEEDUPLEX_MODEL}`,
  open: (o: VoiceOpen, on: Partial<VoiceEvents>) => new Promise<VoiceSession>((resolve, reject) => {
    // I/O edge: connection state for this one session lives in this closure.
    let conn: SeeduplexConn | null = null;
    let sessionId: string | undefined;
    let currentInstructions = o.instructions;
    let muted = Boolean(o.muted);
    let closing = false;
    let opened = false;
    let reconnects = 0;
    let generation = 0; // which connection is current: events and closes from any older socket are ignored
    let timer: ReturnType<typeof setTimeout> | undefined;
    let awaitingUsage = false; // a reply is out but its response.done has not come yet
    let usageArrived: () => void = () => undefined;

    const send = (ev: object) => conn?.send(ev);
    const pacer = makePacer((p) => send(audioAppend(p)));
    pacer.setMuted(muted);

    const session: VoiceSession = {
      sendAudio: (pcm) => pacer.push(pcm),
      setMuted: (m) => { muted = m; pacer.setMuted(m); send(m ? mute() : unmute()); },
      interrupt: () => send(responseCancel()),
      say: (text) => send(sayText(text)),
      updateInstructions: (instructions) => { currentInstructions = instructions; send(sessionUpdate({ ...o, instructions, sessionId })); },
      sendRaw: send,
      sessionId: () => sessionId,
      close: async () => {
        closing = true;
        // Keep (silent) audio flowing until the last reply's response.done: the server only closes the turn then.
        if (awaitingUsage) {
          pacer.setMuted(false);
          await new Promise<void>((r) => { usageArrived = r; setTimeout(r, USAGE_WAIT_MS); });
        }
        pacer.stop();
        await conn?.close();
        on.closed?.();
      },
    };

    // Drops the current socket; bumping the generation first makes its close (and any late event) a no-op.
    const drop = () => {
      generation += 1;
      const old = conn;
      conn = null;
      void old?.close(500);
    };

    // Fatal: the session is over. Nothing may reconnect afterwards (a reconnect would be an orphaned paid session).
    const fail = (message: string) => {
      if (closing) return;
      closing = true;
      on.log?.('voice failed', { message });
      pacer.stop();
      clearTimeout(timer);
      drop();
      if (opened) on.error?.(message);
      else reject(new Error(message));
    };

    const reconnect = async () => {
      if (closing) return;
      if (reconnects >= MAX_RECONNECTS) return fail('voice connection lost');
      reconnects += 1;
      on.log?.('voice reconnect', { attempt: reconnects });
      drop();
      try { await connect(); } catch (e) { fail((e as Error).message); }
    };

    const onEvent = (ev: ServerEvent) => {
      if (ev.kind === 'session') {
        sessionId = ev.sessionId ?? sessionId;
        reconnects = 0;
        if (muted) send(mute());
        if (!opened) { opened = true; clearTimeout(timer); resolve(session); }
        return;
      }
      if (ev.kind === 'error') {
        const code = errorCode(ev);
        if (!isServerError(code)) return fail(ev.message);
        on.log?.('voice server error', { code });
        return void reconnect();
      }
      if (REPLYING.has(ev.kind) || (on.transcript && ev.kind === 'userText' && ev.final)) awaitingUsage = true;
      if (ev.kind === 'responseDone') { awaitingUsage = false; usageArrived(); }
      dispatch(ev, on);
    };

    const connect = async () => {
      const mine = ++generation;
      const current = () => mine === generation && !closing;
      const c = await connectSeeduplex({
        apiKey: cfg.apiKey, url: cfg.url,
        onEvent: (ev) => { if (mine === generation) onEvent(ev); }, // still current while closing: the late usage arrives then
        onClose: (code) => { if (current() && opened) { on.log?.('voice upstream closed', { code }); void reconnect(); } },
      });
      if (!current()) return void c.close(500); // timed out or closed while the handshake was in flight
      conn = c;
      on.log?.('voice connected', { logid: c.logId(), reconnect: reconnects });
      send(sessionCreate({ ...o, instructions: currentInstructions, sessionId }));
    };

    timer = setTimeout(() => { if (!opened) fail('voice session did not start in time'); }, cfg.openTimeoutMs ?? OPEN_TIMEOUT_MS);
    connect().catch((e) => fail((e as Error).message));
  }),
});
