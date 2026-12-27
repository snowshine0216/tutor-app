import { createHash } from 'node:crypto';
import { occurrenceRows, SUBJECTS, type ResolvedProfile } from '@tutor/shared';
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { ServerDeps } from '../figures/feature';
import { gradePhoto, regrade } from '../brain/grade';
import { FriendlyError, type BrainDeps } from '../brain/call';
import { recordUsage } from '../usage/ledger';
import { loadSettings } from '../settings/repo';
import { loadProfile } from '../settings/profile';
import { makeGradeCache } from '../brain/cache';
import { keepImage } from '../trace/images';
import { unavailable } from './brain-errors';
import { sendWithKeepAlive } from './keep-alive';
export { sendError, unavailable } from './brain-errors';

const gradeBody = z.object({
  image: z.string().min(1), mime: z.string().default('image/jpeg'),
  forCheck: z.boolean().optional(),
  subject: z.enum(['auto', ...SUBJECTS]).default('auto'),
});
const regradeBody = z.object({
  worksheetId: z.string(), items: z.array(z.object({
    i: z.number().int().min(0).optional(), n: z.number(), part: z.string().optional(), question: z.string(), answer: z.string(),
    correct_answer: z.string().optional(), accepted_answers: z.array(z.string()).max(8).optional(), options: z.array(z.string()).max(10).optional(),
  })).min(1),
});

export const brainDeps = (deps: ServerDeps, slot: 'grading' | 'practice', profile?: ResolvedProfile): BrainDeps => {
  const pick = deps.brainFor(slot);
  if ('missing' in pick) throw Object.assign(new FriendlyError('provider_unavailable', `Missing ${pick.missing}`), { missing: pick.missing });
  return { ...pick, record: (r) => recordUsage(deps.db, r), now: () => new Date(), keepImage: keepImage(deps.config.dataDir), figures: deps.figures.enabled, profile: profile ?? loadProfile(deps.db, deps.gradePacks) };
};

export const photoBrainDeps = (deps: ServerDeps, log: FastifyBaseLogger): BrainDeps => ({
  ...brainDeps(deps, 'grading'),
  diagnostic: fields => log.warn(fields, 'worksheet model reply'),
});

// Same photo → same worksheet id, so checking it again replaces the earlier result in 学习情况.
const sheetId = (base64: string) => createHash('sha256').update(base64).digest('hex').slice(0, 16);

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

const gradeSheet = async (deps: ServerDeps, body: z.infer<typeof gradeBody>, log: FastifyBaseLogger) => {
  const cache = loadSettings(deps.db).cacheGrading ? makeGradeCache(deps.db) : undefined; // read per request: hot
  const image = { mime: body.mime, base64: body.image };
  const bd = keepSafe(photoBrainDeps(deps, log), image, (f, m) => log.warn(f, m));
  const graded = await gradePhoto(bd, { image, subject: body.subject, cache, worksheetId: sheetId(body.image) });
  deps.figures.record(deps.db, graded.worksheetId, occurrenceRows(graded.items)); // server-owned photo occurrences
  return { ...graded, features: { figures: deps.figures.enabled } };
};

export const gradeRoutes = (app: FastifyInstance, deps: ServerDeps, checks?: import('../teach/check-store').CheckStore) => {
  app.get('/api/cache', async () => makeGradeCache(deps.db).stats());
  app.delete('/api/cache', async () => ({ removed: makeGradeCache(deps.db).clear() }));
  app.post('/api/grade', async (req, reply) => {
    try {
      const body = gradeBody.parse(req.body);
      const work = gradeSheet(deps, body, req.log);
      return await sendWithKeepAlive(reply, work.then(sheet => body.forCheck && checks ? { ...checks.keep(sheet), features: sheet.features } : sheet));
    } catch (e) { return unavailable(reply, e); }
  });
  app.post('/api/regrade', async (req, reply) => {
    try { return { items: await regrade(brainDeps(deps, 'grading'), regradeBody.parse(req.body)) }; } catch (e) { return unavailable(reply, e); }
  });
};
