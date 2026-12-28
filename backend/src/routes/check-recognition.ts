import type { FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import { z } from 'zod';
import type { ServerDeps } from '../figures/feature';
import { loadSettings } from '../settings/repo';
import type { checkSessions } from '../teach/check-session';
import { recordUsage } from '../usage/ledger';
import { recognition } from '../voice/recognition';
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

export const checkRecognitionRoute = (app: FastifyInstance, deps: ServerDeps, sessions: Sessions) => {
  app.get('/ws/check-talk', { websocket: true }, (socket, req) => {
    const parsed = ref.safeParse(req.query);
    if (!parsed.success) return end(socket, 'closed');
    const { checkId, item, session } = parsed.data;
    let finish = () => end(socket, 'closed');
    if (!sessions.claimMic(checkId, item, session, () => finish())) return end(socket, 'closed');
    const provider = voiceOf(deps);
    if ('missing' in provider) return end(socket, 'unavailable');
    const { voice, speed } = loadSettings(deps.db, deps.gradePacks);
    const relay = recognition({
      provider, settings: { voice, speed }, send: m => sendJson(socket, m), disconnect: () => socket.close(),
      usage: u => recordUsage(deps.db, voiceRow(u, { model: provider.model, purpose: 'teach-asr', ref: session, now: new Date() })),
      log: (event, fields) => req.log.info(fields ?? {}, event),
    });
    finish = () => { sendJson(socket, { type: 'closed' }); relay.close(); };
    bindSocket(socket, relay);
  });
};
