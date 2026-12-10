import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const WEB_DIST = fileURLToPath(new URL('../../web/dist', import.meta.url));

export type ServerOptions = { serveWeb?: boolean; logger?: boolean };

const registerWeb = async (app: FastifyInstance) => {
  if (!existsSync(WEB_DIST)) return;
  await app.register(fastifyStatic, { root: WEB_DIST });
  app.setNotFoundHandler((req, reply) =>
    req.url.startsWith('/api') ? reply.code(404).send({ error: 'not found' }) : reply.sendFile('index.html'),
  );
};

export const buildServer = async (opts: ServerOptions = {}): Promise<FastifyInstance> => {
  const app = Fastify({ logger: opts.logger ?? false });
  app.get('/api/health', async () => ({ ok: true }));
  if (opts.serveWeb) await registerWeb(app);
  return app;
};
