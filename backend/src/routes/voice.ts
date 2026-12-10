// Voice routes: POST /api/speak (Doubao read-aloud → WAV). The /ws/voice relay is added in relay.ts (T18).
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../deps';
import type { Config } from '../config';
import { KEY_VARS } from '../config';
import { loadSettings } from '../settings/repo';
import { recordUsage } from '../usage/ledger';
import { seeduplexProvider } from '../voice/seeduplex/provider';
import { speakText } from '../voice/speak';
import { speakCache } from '../voice/speak-cache';
import { voiceRow } from '../voice/usage';
import { wavFromPcm } from '../voice/wav';
import { OUTPUT_RATE } from '../voice/seeduplex/events';
import type { VoiceProvider } from '../voice/types';

const speakBody = z.object({ text: z.string().trim().min(1).max(800) });

export const configVoice = (config: Config) => (): VoiceProvider | { missing: string } =>
  config.keys.doubao ? seeduplexProvider({ apiKey: config.keys.doubao }) : { missing: KEY_VARS.doubao };

export const voiceOf = (deps: AppDeps) => (deps.voice ?? configVoice(deps.config))();

export const voiceRoutes = (app: FastifyInstance, deps: AppDeps) => {
  app.get('/api/speak/cache', async () => speakCache(deps.config.dataDir).stats());
  app.delete('/api/speak/cache', async () => ({ removed: speakCache(deps.config.dataDir).clear() }));
  app.post('/api/speak', async (req, reply) => {
    const body = speakBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ code: 'bad_request', issues: body.error.issues });
    const provider = voiceOf(deps);
    if ('missing' in provider) return reply.code(503).send({ code: 'provider_unavailable', missing: provider.missing });
    const s = loadSettings(deps.db); // read per request: hot
    const input = { text: body.data.text, voice: s.voice, speed: s.speed };
    const cache = speakCache(deps.config.dataDir);
    const hit = cache.get(input);
    if (hit) return reply.type('audio/wav').header('x-cache', 'hit').send(hit);
    const t0 = Date.now();
    try {
      const spoken = await speakText(provider, input);
      spoken.usage.forEach((u) => recordUsage(deps.db, voiceRow(u, { model: provider.model, purpose: 'speak', now: new Date(), latencyMs: Date.now() - t0 })));
      const wav = wavFromPcm(spoken.pcm, OUTPUT_RATE);
      if (spoken.pcm.length) cache.put(input, wav);
      return reply.type('audio/wav').header('x-cache', 'miss').send(wav);
    } catch (e) {
      req.log.warn({ err: (e as Error).message }, 'read-aloud failed');
      return reply.code(502).send({ code: 'provider_error', message: (e as Error).message });
    }
  });
};
