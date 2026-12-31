import type { FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import { z } from 'zod';
import type { ServerDeps } from '../figures/feature';
import { loadSettings } from '../settings/repo';
import type { checkSessions } from '../teach/check-session';
import { onTraceCleared } from '../trace/repo';
import { recordUsage, type UsageRow } from '../usage/ledger';
import { recognition } from '../voice/recognition';
import { makeTurnBuffer, type VoiceTurn } from '../voice/transcript';
import type { VoiceProvider } from '../voice/types';
import { voiceRow } from '../voice/usage';
import { voiceOf } from './voice-session-provider';

const ref = z.object({
  checkId: z.string().uuid(), item: z.coerce.number().int().nonnegative(), session: z.string().uuid(),
});

const sendJson = (socket: WebSocket, message: object) => {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
};

const end = (socket: WebSocket, type: 'closed' | 'unavailable') => {
  sendJson(socket, { type });
  socket.close();
};

type Sessions = ReturnType<typeof checkSessions>;

const bindSocket = (socket: WebSocket, relay: ReturnType<typeof recognition>) => {
  socket.on('message', (data, binary) => { if (binary && Buffer.isBuffer(data)) relay.audio(data); });
  socket.on('close', relay.close);
};

const emptyAsrRow = (provider: VoiceProvider, session: string, worksheetId: string, turns: VoiceTurn[]): UsageRow => ({
  ts: Date.now(), kind: 'voice', provider: provider.id, model: provider.model,
  purpose: 'teach-asr', ref: session, ok: true,
  inputTokens: 0, cachedInputTokens: 0, outputTokens: 0,
  inputAudioTokens: 0, cachedAudioTokens: 0, outputAudioTokens: 0,
  cost: 0, currency: 'CNY',
  meta: { turns, ...(worksheetId ? { worksheetId } : {}) },
});

const asrCallbacks = (deps: ServerDeps, provider: VoiceProvider, session: string, worksheetId: string, isEcho: (text: string) => boolean) => {
  const buf = makeTurnBuffer();
  const offClear = onTraceCleared(deps.db, () => { buf.take(); });
  return {
    onTranscript: (text: string) => { if (!isEcho(text)) buf.childFinal(text); },
    usage: (u: Parameters<typeof voiceRow>[0]) => {
      const turns = buf.take();
      recordUsage(deps.db, voiceRow(u, {
        model: provider.model, purpose: 'teach-asr', ref: session, now: new Date(),
        ...(worksheetId ? { worksheetId } : {}), ...(turns.length ? { turns } : {}),
      }));
    },
    onClose: () => {
      offClear(); const turns = buf.take();
      if (turns.length) recordUsage(deps.db, emptyAsrRow(provider, session, worksheetId, turns));
    },
  };
};

const startRecognition = (
  socket: WebSocket, reqLog: { info: (obj: object, msg: string) => void }, deps: ServerDeps,
  provider: VoiceProvider, session: string, claimed: { worksheetId: string; isEcho: (text: string) => boolean },
) => {
  const { voice, speed } = loadSettings(deps.db, deps.gradePacks);
  return recognition({
    provider, settings: { voice, speed }, send: m => sendJson(socket, m), disconnect: () => socket.close(),
    ...asrCallbacks(deps, provider, session, claimed.worksheetId, claimed.isEcho),
    log: (event, fields) => reqLog.info(fields ?? {}, event),
  });
};

export const checkRecognitionRoute = (app: FastifyInstance, deps: ServerDeps, sessions: Sessions) => {
  app.get('/ws/check-talk', { websocket: true }, (socket, req) => {
    const parsed = ref.safeParse(req.query);
    if (!parsed.success) return end(socket, 'closed');
    const { checkId, item, session } = parsed.data;
    let finish = () => end(socket, 'closed');
    const claimed = sessions.claimMic(checkId, item, session, () => finish());
    if (!claimed) return end(socket, 'closed');
    const provider = voiceOf(deps);
    if ('missing' in provider) return end(socket, 'unavailable');
    const relay = startRecognition(socket, req.log, deps, provider, session, claimed);
    finish = () => { sendJson(socket, { type: 'closed' }); relay.close(); };
    bindSocket(socket, relay);
  });
};
