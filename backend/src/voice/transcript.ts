// Per-session voice transcript buffer: keeps final texts and self-spoken lines once, never partials or audio.
import type { UsageRow } from '../usage/ledger';
import type { VoiceUsage } from './seeduplex/events';
import type { VoiceEvents, VoiceOpen, VoiceProvider, VoiceSession } from './types';
import { voiceRow } from './usage';

export type VoiceTurn = { who: 'child' | 'tutor'; text: string };
type SocketLike = { sendJson: (m: object) => void; sendBinary: (b: Buffer) => void; close: () => void };
type TranscriptDeps = { socket: SocketLike; provider: VoiceProvider; record: (r: UsageRow) => void; now: () => Date };
type BufState = { turns: VoiceTurn[]; pendingEcho?: string; pendingSay?: string; retrySay?: string };

const MAX_TEXT = 20_000;
const clip = (text: string): string => text.trim().slice(0, MAX_TEXT);

type TurnBuffer = {
  childFinal: (text: string) => void;
  tutorFinal: (text: string) => void;
  tutorSay: (text: string) => void;
  audioArrived: () => void;
  take: () => VoiceTurn[];
};

const addTurn = (st: BufState, who: VoiceTurn['who'], raw: string) => {
  const text = clip(raw);
  if (text) st.turns = [...st.turns, { who, text }];
};

const onTutorFinal = (st: BufState, raw: string) => {
  const text = clip(raw);
  const isEcho = st.pendingEcho !== undefined && text === st.pendingEcho;
  st.pendingEcho = undefined;
  st.retrySay = undefined;
  st.pendingSay = text || undefined;
  if (!isEcho && text) st.turns = [...st.turns, { who: 'tutor', text }];
};

const onTutorSay = (st: BufState, raw: string) => {
  const text = clip(raw);
  if (!text) return;
  const dup = st.pendingSay === text || st.retrySay === text;
  st.retrySay = st.pendingSay === text ? text : undefined;
  st.pendingSay = undefined;
  st.pendingEcho = text;
  if (!dup) st.turns = [...st.turns, { who: 'tutor', text }];
};

const resetPending = (st: BufState) => {
  st.pendingEcho = undefined;
  st.pendingSay = undefined;
  st.retrySay = undefined;
};

export const makeTurnBuffer = (): TurnBuffer => {
  const st: BufState = { turns: [] };
  return {
    childFinal: (raw) => { resetPending(st); addTurn(st, 'child', raw); },
    tutorFinal: (raw) => onTutorFinal(st, raw),
    tutorSay: (raw) => onTutorSay(st, raw),
    audioArrived: () => { st.retrySay = undefined; },
    take: () => { const out = st.turns; st.turns = []; resetPending(st); return out; },
  };
};

const emptyVoiceRow = (turns: VoiceTurn[], m: { provider: string; model: string; ref?: string; now: Date }): UsageRow => ({
  ts: m.now.getTime(), kind: 'voice', provider: m.provider, model: m.model, purpose: 'voice', ref: m.ref, ok: true,
  inputTokens: 0, cachedInputTokens: 0, outputTokens: 0,
  inputAudioTokens: 0, cachedAudioTokens: 0, outputAudioTokens: 0,
  cost: 0, currency: 'CNY', meta: { turns },
});

const usageWithTurns = (u: VoiceUsage, buf: TurnBuffer, m: { model: string; purpose: string; ref?: string; now: Date }): UsageRow => {
  const turns = buf.take();
  return voiceRow(u, turns.length ? { ...m, turns } : m);
};

const wrapListeners = (
  d: TranscriptDeps, buf: TurnBuffer, getSid: () => string | undefined, active: () => boolean,
  bot: BotMemo, on: Partial<VoiceEvents>,
): Partial<VoiceEvents> => ({
  ...on,
  audioStarted: () => { if (active()) buf.audioArrived(); on.audioStarted?.(); },
  audio: (pcm) => { if (active() && pcm.length) buf.audioArrived(); on.audio?.(pcm); },
  userText: (text, final) => { if (final && active()) buf.childFinal(text); on.userText?.(text, final); },
  botText: (text, done) => {
    if (done) { bot.last = text || bot.buf; bot.buf = ''; } else bot.buf += text;
    on.botText?.(text, done);
  },
  usage: (u) => d.record(usageWithTurns(u, buf, { model: d.provider.model, purpose: 'voice', ref: getSid(), now: d.now() })),
} as Partial<VoiceEvents>);

type BotMemo = { buf: string; last: string };

const flushBuffer = (d: TranscriptDeps, buf: TurnBuffer, ref: string | undefined) => {
  const waiting = buf.take();
  if (waiting.length) d.record(emptyVoiceRow(waiting, { provider: d.provider.id, model: d.provider.model, ref, now: d.now() }));
};

const wrapSession = (d: TranscriptDeps, s: VoiceSession, buf: TurnBuffer): VoiceSession => ({
  ...s,
  say: (text) => { buf.tutorSay(text); s.say(text); },
  close: async () => {
    try { await s.close(); } finally { flushBuffer(d, buf, s.sessionId()); }
  },
});

type ActiveRef = { current: { buf: TurnBuffer; bot: BotMemo } | null };

const wrapSocket = (socket: SocketLike, ref: ActiveRef): SocketLike => ({
  ...socket,
  sendJson: (m) => {
    const msg = m as { type?: unknown; text?: unknown; done?: unknown };
    if (ref.current && msg.type === 'botText' && msg.done === true) {
      const text = typeof msg.text === 'string' && msg.text ? msg.text : ref.current.bot.last;
      ref.current.buf.tutorFinal(text);
    }
    socket.sendJson(m);
  },
});

export const withTranscript = (d: TranscriptDeps): { socket: SocketLike; provider: VoiceProvider } => {
  const active: ActiveRef = { current: null };
  let gen = 0;
  const open = async (o: VoiceOpen, on: Partial<VoiceEvents>): Promise<VoiceSession> => {
    const mine = ++gen;
    const buf = makeTurnBuffer();
    const bot: BotMemo = { buf: '', last: '' };
    active.current = { buf, bot };
    let raw: VoiceSession | undefined;
    raw = await d.provider.open(o, wrapListeners(d, buf, () => raw?.sessionId(), () => mine === gen, bot, on) as Partial<VoiceEvents>);
    return wrapSession(d, raw, buf);
  };
  return { socket: wrapSocket(d.socket, active), provider: { ...d.provider, open } };
};
