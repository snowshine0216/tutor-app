// Voice read-aloud routes: POST /api/speak (Doubao read-aloud → WAV) and its cache.
import { PassThrough } from 'node:stream';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { ServerDeps } from '../figures/feature';
import { loadSettings } from '../settings/repo';
import { recordUsage } from '../usage/ledger';
import { speakCache } from '../voice/speak-cache';
import { createSpeakHub, type SpeakHub } from '../voice/speak-stream';
import { voiceRow } from '../voice/usage';
import { wavStreamHeader } from '../voice/wav';
import { OUTPUT_RATE } from '../voice/seeduplex/events';
import { voiceOf } from './voice-session-provider';

const speakBody = z.object({ text: z.string().trim().min(1).max(800) });

const recordSpeak = (deps: ServerDeps, model: string, reply: string, usage: Parameters<typeof voiceRow>[0], t0: number) =>
  recordUsage(deps.db, voiceRow(usage, { model, purpose: 'speak', now: new Date(), latencyMs: Date.now() - t0, reply: reply.slice(0, 20_000) }));

const closeSpeak = (sub: ReturnType<SpeakHub['subscribe']>, stream: PassThrough | null, reply: FastifyReply, settle: (r: FastifyReply) => void) => {
  if (reply.raw.writableEnded) return;
  sub.unsubscribe();
  if (stream) stream.destroy();
  else { reply.hijack(); settle(reply); }
};

const writeSpeakChunk = (chunk: Buffer, out: PassThrough) => { if (!out.destroyed && !out.writableEnded) out.write(chunk); };

const pipeSpeak = (sub: ReturnType<SpeakHub['subscribe']>, req: FastifyRequest, reply: FastifyReply) =>
  new Promise<FastifyReply>((resolve) => {
    let stream: PassThrough | null = null;
    let settled = false;
    const settle = (r: FastifyReply) => { if (!settled) { settled = true; resolve(r); } };
    const open = () => {
      stream = new PassThrough();
      stream.write(wavStreamHeader(OUTPUT_RATE));
      settle(reply.type('audio/wav').header('x-cache', 'miss').send(stream));
      return stream;
    };
    reply.raw.on('close', () => closeSpeak(sub, stream, reply, settle));
    sub.onChunk((chunk) => { if (!settled || stream) writeSpeakChunk(chunk, stream ?? open()); })
      .onEnd(() => { stream?.end(); })
      .onError((e) => {
        req.log.warn({ err: e.message }, 'read-aloud failed');
        if (stream) stream.destroy(e);
        else settle(reply.code(502).send({ code: 'provider_error', message: e.message }));
      });
  });

const streamFromHub = (hub: SpeakHub, deps: ServerDeps, req: FastifyRequest, reply: FastifyReply, text: string) => {
  const provider = voiceOf(deps);
  if ('missing' in provider) return reply.code(503).send({ code: 'provider_unavailable', missing: provider.missing });
  const s = loadSettings(deps.db);
  const input = { text, voice: s.voice, speed: s.speed };
  const cache = speakCache(deps.config.dataDir);
  const hit = cache.get(input);
  if (hit) return reply.type('audio/wav').header('x-cache', 'hit').send(hit);
  const t0 = Date.now();
  const sub = hub.subscribe(input, provider, { onCache: (i, wav) => cache.put(i, wav), onUsage: (u) => recordSpeak(deps, provider.model, text, u, t0) });
  return pipeSpeak(sub, req, reply);
};

export const voiceRoutes = (app: FastifyInstance, deps: ServerDeps) => {
  const speakHub = createSpeakHub();
  app.addHook('preClose', async () => speakHub.shutdown());
  app.get('/api/speak/cache', async () => speakCache(deps.config.dataDir).stats());
  app.delete('/api/speak/cache', async () => ({ removed: speakCache(deps.config.dataDir).clear() }));
  app.post('/api/speak', async (req, reply) => {
    const body = speakBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ code: 'bad_request', issues: body.error.issues });
    return streamFromHub(speakHub, deps, req, reply, body.data.text);
  });
};
