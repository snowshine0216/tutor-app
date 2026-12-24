import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { AppDeps } from './deps';
import { providerStatus } from './config';
import { allowedRequest } from './guard';
import { explainRoutes } from './routes/explain';
import { gradeRoutes } from './routes/grade';
import { labRoutes } from './routes/lab';
import { settingsRoutes } from './routes/settings';
import { usageRoutes } from './routes/usage';
import { practiceRoutes } from './routes/practice';
import { memoryRoutes } from './routes/memory';
import { ON, OFF } from './figures/feature';
import type { SweepOptions } from './figures/sweep';
import { traceRoutes } from './routes/trace';
import { videoRoutes } from './routes/video';
import { videoService } from './video/service';
import { readingRoutes } from './routes/reading';
import { knowledgeRoutes } from './routes/knowledge';
import { promptRoutes } from './routes/prompts';
import { voiceRoutes } from './routes/voice';

const WEB_DIST = fileURLToPath(new URL('../../web/dist', import.meta.url));

export type ServerOptions = { serveWeb?: boolean; logger?: boolean } & SweepOptions;

const registerWeb = async (app: FastifyInstance) => {
  if (!existsSync(WEB_DIST)) return;
  await app.register(fastifyStatic, { root: WEB_DIST });
  app.setNotFoundHandler((req, reply) =>
    req.url.startsWith('/api') ? reply.code(404).send({ error: 'not found' }) : reply.sendFile('index.html'),
  );
};

export const buildServer = async (input: AppDeps, opts: ServerOptions = {}): Promise<FastifyInstance> => {
  const deps = { ...input, figures: input.config.figuresEnabled ? ON : OFF };
  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 15 * 1024 * 1024 });
  app.addHook('onRequest', async (req, reply) => {
    if (!allowedRequest({ host: req.headers.host, origin: req.headers.origin }, deps.config.publicHost)) return reply.code(403).send({ error: 'forbidden' });
  });
  await app.register(fastifyWebsocket, { options: { maxPayload: 1024 * 1024 } });
  app.get('/api/health', async () => ({ ok: true, providers: providerStatus(deps.config) }));
  [gradeRoutes, explainRoutes, labRoutes, settingsRoutes, usageRoutes, practiceRoutes, memoryRoutes, traceRoutes, knowledgeRoutes, promptRoutes].forEach((register) => register(app, deps));
  deps.figures.routes(app, deps); // off: POST /api/figures and /api/attempts/:id/figure are plain 404s
  const video = videoService(deps);
  videoRoutes(app, deps, undefined, video);
  voiceRoutes(app, deps, readingRoutes(app, deps), video);
  if (opts.serveWeb) await registerWeb(app);
  const stop = deps.figures.sweep(deps.db, deps.config.dataDir, opts);
  app.addHook('onClose', async () => stop());
  return app;
};
