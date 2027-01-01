import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Conversation } from '../brain/reading';
import type { ServerDeps } from '../figures/feature';
import { understandSessions, EXPIRED, GONE } from '../understand/session';
import { brainDeps, unavailable } from './grade';
import { understandRecognitionRoute } from './understand-recognition';

const id = z.string().uuid();
const ref = z.object({ id, n: z.number().int().positive(), session: id.optional() });
const event = z.discriminatedUnion('type', [
  z.object({ type: z.literal('child'), text: z.string().trim().min(1).max(500), id: id.optional() }),
  z.object({ type: z.literal('tap'), part: z.string().trim().min(1).max(200) }),
  z.object({ type: z.literal('silence'), elapsedMs: z.number().int().min(0).max(60_000) }),
  z.object({ type: z.literal('repeat') }),
  z.object({ type: z.literal('retry') }),
  z.object({ type: z.literal('dont_understand'), id: id.optional() }),
  z.object({ type: z.literal('stop') }),
]);

type Sessions = ReturnType<typeof understandSessions>;
type Find = (id: string) => Conversation | undefined;

const startRoute = (app: FastifyInstance, find: Find, sessions: Sessions) => {
  app.post('/api/read/understand/start', async (req, reply) => {
    try {
      const body = ref.parse(req.body);
      const page = find(body.id);
      return page ? await sessions.start(page, body.n) : GONE;
    } catch (e) { return unavailable(reply, e); }
  });
};

const eventRoute = (app: FastifyInstance, find: Find, sessions: Sessions) => {
  app.post('/api/read/understand/event', async (req, reply) => {
    try {
      const body = ref.extend({ event }).parse(req.body);
      const page = find(body.id);
      if (!page) return GONE;
      if (!body.session) return EXPIRED;
      return await sessions.send(page, body.n, body.session, body.event);
    } catch (e) { return unavailable(reply, e); }
  });
};

export const understandRoutes = (app: FastifyInstance, deps: ServerDeps, find: Find) => {
  const sessions = understandSessions(() => brainDeps(deps, 'grading'));
  app.addHook('onClose', async () => sessions.close());
  startRoute(app, find, sessions);
  eventRoute(app, find, sessions);
  understandRecognitionRoute(app, deps, sessions);
};
