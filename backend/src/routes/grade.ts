import { createHash } from 'node:crypto';
import { occurrenceRows, SUBJECTS } from '@tutor/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { ServerDeps } from '../figures/feature';
import { gradePhoto, regrade } from '../brain/grade';
import { FriendlyError, type BrainDeps } from '../brain/call';
import { recordUsage } from '../usage/ledger';
import { loadSettings } from '../settings/repo';
import { makeGradeCache } from '../brain/cache';
import { keepImage } from '../trace/images';
import { FigureError } from '../figures/store';

const gradeBody = z.object({
  image: z.string().min(1), mime: z.string().default('image/jpeg'),
  subject: z.enum(['auto', ...SUBJECTS]).default('auto'),
});
const regradeBody = z.object({
  worksheetId: z.string(), items: z.array(z.object({
    i: z.number().int().min(0).optional(), n: z.number(), part: z.string().optional(), question: z.string(), answer: z.string(),
    correct_answer: z.string().optional(), accepted_answers: z.array(z.string()).max(8).optional(), options: z.array(z.string()).max(10).optional(),
  })).min(1),
});

const STATUS = { provider_unavailable: 503, provider_error: 502, unreadable: 502, no_items: 422 } as const;

type ErrorReply = { status: number; body: Record<string, unknown> };

const errorReply = (e: unknown): ErrorReply | null => {
  if (e instanceof z.ZodError) return { status: 400, body: { code: 'bad_request', issues: e.issues } };
  if (e instanceof FigureError) return { status: e.status, body: { code: e.code, message: e.message } };
  if (e instanceof FriendlyError) return { status: STATUS[e.code], body: { code: e.code, message: e.message } };
  return null;
};

export const sendError = (reply: FastifyReply, e: unknown) => {
  const mapped = errorReply(e);
  if (mapped) return reply.code(mapped.status).send(mapped.body);
  throw e;
};

export const brainDeps = (deps: ServerDeps, slot: 'grading' | 'practice'): BrainDeps => {
  const pick = deps.brainFor(slot);
  if ('missing' in pick) throw Object.assign(new FriendlyError('provider_unavailable', `Missing ${pick.missing}`), { missing: pick.missing });
  return { ...pick, record: (r) => recordUsage(deps.db, r), now: () => new Date(), keepImage: keepImage(deps.config.dataDir), figures: deps.figures.enabled };
};

// Same photo → same worksheet id, so checking it again replaces the earlier result in 学习情况.
const sheetId = (base64: string) => createHash('sha256').update(base64).digest('hex').slice(0, 16);

export const unavailableReply = (e: unknown): ErrorReply | null =>
  e instanceof FriendlyError && e.code === 'provider_unavailable'
    ? { status: 503, body: { code: e.code, missing: (e as FriendlyError & { missing: string }).missing } }
    : errorReply(e);

export const unavailable = (reply: FastifyReply, e: unknown) => {
  const mapped = unavailableReply(e);
  if (mapped) return reply.code(mapped.status).send(mapped.body);
  throw e;
};

const keepSafe = (bd: BrainDeps, img: { mime: string; base64: string }, warn: (f: object, m: string) => void) => {
  try {
    bd.keepImage?.(img);
    return bd;
  } catch (e) {
    warn({ err: (e as Error).message }, 'keep photo failed');
    const { keepImage: _keepImage, ...withoutPhoto } = bd;
    return withoutPhoto;
  }
};

export const gradeRoutes = (app: FastifyInstance, deps: ServerDeps) => {
  app.get('/api/cache', async () => makeGradeCache(deps.db).stats());
  app.delete('/api/cache', async () => ({ removed: makeGradeCache(deps.db).clear() }));
  app.post('/api/grade', async (req, reply) => {
    try {
      const body = gradeBody.parse(req.body);
      const cache = loadSettings(deps.db).cacheGrading ? makeGradeCache(deps.db) : undefined; // read per request: hot
      const image = { mime: body.mime, base64: body.image };
      const bd = keepSafe(brainDeps(deps, 'grading'), image, (f, m) => req.log.warn(f, m));
      const graded = await gradePhoto(bd, { image, subject: body.subject, cache, worksheetId: sheetId(body.image) });
      deps.figures.record(deps.db, graded.worksheetId, occurrenceRows(graded.items)); // the server's own list of what this photo holds (T107 review #6)
      return { ...graded, features: { figures: deps.figures.enabled } };
    } catch (e) { return unavailable(reply, e); }
  });
  app.post('/api/regrade', async (req, reply) => {
    try { return { items: await regrade(brainDeps(deps, 'grading'), regradeBody.parse(req.body)) }; } catch (e) { return unavailable(reply, e); }
  });
};
