import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { resolveProfile, SUBJECTS } from '@tutor/shared';
import type { AppDeps } from '../deps';
import { providerStatus } from '../config';
import { loadProfile } from '../settings/profile';
import { BRAIN_MODELS } from '../brain/registry';
import { EFFORTS } from '../brain/types';
import { newId } from '../brain/call';
import { keepImage } from '../trace/images';
import { recordUsage } from '../usage/ledger';
import { runLab, type LabColumn } from '../lab/run';
import { disagreements } from '../lab/compare';
import { labProfileKey, listFixtureRuns, saveLabRuns } from '../lab/store';
import { aggregate, scoreRun, type TruthItem } from '../lab/score';
import { deleteFixture, getFixture, listFixtures, saveFixture } from '../lab/fixtures';
import { sendError } from './grade';

const subject = z.enum(['auto', ...SUBJECTS]).default('auto');
const choice = z.object({ provider: z.enum(['deepseek', 'qwen']), effort: z.enum(['off', 'low', 'medium', 'high']) });
const runBody = z.object({
  image: z.string().min(1).optional(), mime: z.string().default('image/jpeg'), subject,
  fixtureId: z.string().optional(),
  runs: z.array(choice).min(1).max(8),
}).refine((b) => b.image || b.fixtureId, { message: 'image or fixtureId is required' });
const truthItem = z.object({ n: z.number().int(), part: z.string().max(20).optional(), question: z.string().optional(), answer: z.string() });
const fixtureBody = z.object({
  image: z.string().min(1), mime: z.string().default('image/jpeg'), subject,
  truth: z.array(truthItem).min(1).max(30), note: z.string().max(200).optional(),
});

type Photo = { image: string; mime: string; subject: z.infer<typeof subject>; truth?: TruthItem[]; fixtureId: string | null };
type RunBody = z.infer<typeof runBody>;

const photoFor = (deps: AppDeps, b: RunBody): Photo | null => {
  if (!b.fixtureId) return { image: b.image ?? '', mime: b.mime, subject: b.subject, fixtureId: null };
  const f = getFixture(deps.db, b.fixtureId);
  return f && { image: f.image, mime: f.mime, subject: f.subject as Photo['subject'], truth: f.truth, fixtureId: f.id };
};

const withScore = (truth?: TruthItem[]) => (c: LabColumn) =>
  truth ? { ...c, score: scoreRun(truth, c.ok ? c.items : []) } : c;

const runPhoto = async (deps: AppDeps, p: Photo, runs: RunBody['runs']) => {
  const runId = newId();
  const now = () => new Date();
  const profile = loadProfile(deps.db, deps.gradePacks);
  const figures = Boolean(deps.config.figuresEnabled);
  const columns = (await runLab(
    { pick: deps.pickBrain, record: (r) => recordUsage(deps.db, r), now, keepImage: keepImage(deps.config.dataDir), profile, figures },
    { runId, image: { mime: p.mime, base64: p.image }, subject: p.subject, choices: runs },
  )).map(withScore(p.truth));
  saveLabRuns(deps.db, { runId, ts: now().getTime(), fixtureId: p.fixtureId, columns, profileKey: labProfileKey(profile, figures) });
  return { runId, fixtureId: p.fixtureId, columns, disagree: disagreements(columns) };
};

const statsFor = (deps: AppDeps) => {
  const profile = loadProfile(deps.db, deps.gradePacks);
  const figures = Boolean(deps.config.figuresEnabled);
  return aggregate(listFixtureRuns(deps.db, labProfileKey(profile, figures), labProfileKey(resolveProfile(), figures)));
};

export const labRoutes = (app: FastifyInstance, deps: AppDeps) => {
  app.get('/api/brain/models', async () => {
    const status = providerStatus(deps.config);
    return { efforts: EFFORTS, models: BRAIN_MODELS.map((m) => ({ ...m, ...status[m.id] })) };
  });
  app.post('/api/lab/run', async (req, reply) => {
    try {
      const body = runBody.parse(req.body);
      const photo = photoFor(deps, body);
      return photo ? await runPhoto(deps, photo, body.runs) : reply.code(404).send({ code: 'not_found' });
    } catch (e) { return sendError(reply, e); }
  });
  app.get('/api/lab/fixtures', async () => ({ fixtures: listFixtures(deps.db) }));
  app.post('/api/lab/fixtures', async (req, reply) => {
    try {
      const body = fixtureBody.parse(req.body);
      return { id: saveFixture(deps.db, deps.config.dataDir, body, { id: newId(), ts: Date.now() }).id };
    } catch (e) { return sendError(reply, e); }
  });
  app.delete<{ Params: { id: string } }>('/api/lab/fixtures/:id', async (req) => {
    deleteFixture(deps.db, req.params.id);
    return { ok: true };
  });
  app.get('/api/lab/stats', async () => ({ stats: statsFor(deps) }));
};
