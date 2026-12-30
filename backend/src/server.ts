import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { AppDeps } from './deps';
import { providerStatus } from './config';
import { allowedRequest } from './guard';
import { explainRoutes } from './routes/explain';
import { checkTalkRoutes } from './routes/check-talk';
import { gradeRoutes } from './routes/grade';
import { labRoutes } from './routes/lab';
import { settingsRoutes } from './routes/settings';
import { usageRoutes } from './routes/usage';
import { practiceRoutes } from './routes/practice';
import { memoryRoutes } from './routes/memory';
import { ON, OFF } from './figures/feature';
import type { SweepOptions } from './figures/sweep';
import { traceRoutes } from './routes/trace';
import { offsiteRoutes } from './routes/offsite';
import { startTracingLoop, type TracingLoopOptions } from './tracing/loop';
import { videoRoutes } from './routes/video';
import { videoService } from './video/service';
import { readingRoutes } from './routes/reading';
import { knowledgeRoutes } from './routes/knowledge';
import { promptRoutes } from './routes/prompts';
import { taskRoutes } from './routes/tasks';
import { diaryRoutes } from './routes/diary';
import { diaryMediaRoutes } from './routes/diary-media';
import { startDiaryMediaSweep } from './diary/media-sweep';
import { voiceRoutes } from './routes/voice';
import { dictationRoutes } from './routes/dictation';
import { talkTranscribeRoutes } from './routes/talk-transcribe';
import { talkMicReportRoutes } from './routes/talk-mic-report';
import { photoRoutes } from './routes/photos';
import { htmlTabRoutes } from './routes/html-tabs';
import { tryLinkPhotos } from './photos/link';

const WEB_DIST = fileURLToPath(new URL('../../web/dist', import.meta.url));

export type ServerOptions = { serveWeb?: boolean; webRoot?: string; logger?: FastifyServerOptions['logger']; tracing?: TracingLoopOptions } & SweepOptions;

const registerWeb = async (app: FastifyInstance, root = WEB_DIST) => {
  if (!existsSync(root)) return;
  await app.register(fastifyStatic, { root });
  // Without this the page's catch-all route accepts any socket address and closes it at once.
  app.addHook('onRequest', async (req, reply) => {
    if (req.url.startsWith('/ws/') && req.routeOptions.url === '/*') return reply.code(404).send({ error: 'not found' });
  });
  app.setNotFoundHandler((req, reply) =>
    req.url.startsWith('/api') ? reply.code(404).send({ error: 'not found' }) : reply.sendFile('index.html'),
  );
};

const attachTracing = (app: FastifyInstance, deps: AppDeps, opts: ServerOptions) => {
  const loop = deps.config.tracing
    ? startTracingLoop({ db: deps.db, config: deps.config, tracing: deps.config.tracing, logWarn: (f, m) => app.log.warn(f, m), ...opts.tracing })
    : null;
  traceRoutes(app, deps, { status: loop?.status, now: opts.tracing?.now });
  offsiteRoutes(app, deps, opts.tracing?.now);
  return () => loop?.stop();
};

const registerRoutes = (app: FastifyInstance, deps: AppDeps & { figures: typeof ON | typeof OFF }) => {
  const checks = checkTalkRoutes(app, deps);
  gradeRoutes(app, deps, checks);
  memoryRoutes(app, deps, checks);
  practiceRoutes(app, deps, checks);
  [explainRoutes, labRoutes, settingsRoutes, usageRoutes, knowledgeRoutes, promptRoutes, taskRoutes, diaryRoutes, photoRoutes, dictationRoutes, htmlTabRoutes, talkTranscribeRoutes, talkMicReportRoutes].forEach((register) => register(app, deps));
  tryLinkPhotos(deps.db, deps.config.dataDir, (f, m) => app.log.warn(f, m), deps.figures);
};

const attachDiaryMedia = (app: FastifyInstance, deps: AppDeps) => {
  const mediaR2 = diaryMediaRoutes(app, deps);
  return mediaR2 ? startDiaryMediaSweep(deps.db, mediaR2, { logWarn: (f, m) => app.log.warn(f, m) }) : () => undefined;
};

const attachFeatures = (app: FastifyInstance, deps: AppDeps & { figures: typeof ON | typeof OFF }, opts: ServerOptions) => {
  const stopTracing = attachTracing(app, deps, opts);
  const stopMediaSweep = attachDiaryMedia(app, deps);
  deps.figures.routes(app, deps); // off: POST /api/figures and /api/attempts/:id/figure are plain 404s
  const video = videoService(deps);
  videoRoutes(app, deps, undefined, video);
  readingRoutes(app, deps); voiceRoutes(app, deps);
  return () => { stopMediaSweep(); stopTracing(); };
};

export const buildServer = async (input: AppDeps, opts: ServerOptions = {}): Promise<FastifyInstance> => {
  const deps = { ...input, figures: input.config.figuresEnabled ? ON : OFF };
  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 15 * 1024 * 1024 });
  app.addHook('onRequest', async (req, reply) => {
    if (!allowedRequest({ host: req.headers.host, origin: req.headers.origin }, deps.config.publicHost)) return reply.code(403).send({ error: 'forbidden' });
  });
  await app.register(fastifyWebsocket, { options: { maxPayload: 1024 * 1024 } });
  app.get('/api/health', async () => ({ ok: true, providers: providerStatus(deps.config) }));
  registerRoutes(app, deps);
  const stopFeatures = attachFeatures(app, deps, opts);
  if (opts.serveWeb) await registerWeb(app, opts.webRoot);
  const stop = deps.figures.sweep(deps.db, deps.config.dataDir, opts);
  app.addHook('onClose', async () => { stop(); stopFeatures(); });
  return app;
};
