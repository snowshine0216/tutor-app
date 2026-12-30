import { forTopicWithSaved, topicLookup, setLink, withTopics } from '../memory/links';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { homeworkAttempts, SUBJECTS, TRANSFER_VARIANTS } from '@tutor/shared';
import type { ServerDeps } from '../figures/feature';
import { newId } from '../brain/call';
import { listAttempts, listAttemptsWithSaved, markReview, saveAttempts, toAttempt } from '../memory/attempts';
import { summarize } from '../memory/summary';
import { attemptHistory } from '../memory/history';
import { sendError } from './grade';
import { attemptManagementRoutes } from './attempt-management';
import { addedQuestionRoutes } from './added-questions';
import { bindingSchema, hasForeignFigureKey, linkAll } from '../figures/bind';
import type { Resolved } from '../figures/store';
import type { Db } from '../store/db';
import { tryLinkPhotos } from '../photos/link';
import { attachPhotos } from '../photos/read';
import { explainedCounts } from '../memory/explained';
import type { CheckStore } from '../teach/check-store';
import { explainedListRoutes } from './explained';

const attemptBase = z.object({
  knowledgeId: z.number().int().positive().optional(), source: z.enum(['homework', 'practice']), subject: z.enum(SUBJECTS), skill: z.string().max(80),
  question: z.string().max(600), student: z.string().max(200), correct: z.string().max(200), right: z.boolean(),
  err: z.string().max(20).default(''), level: z.number().int().min(0).max(10).optional(), worksheetId: z.string().max(80).optional(),
});
// Off (FIGURES_ENABLED unset), `figure` is not part of the contract: it is stripped like any other unknown key.
const attempt = attemptBase.extend({ figure: bindingSchema.optional() });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const summaryQuery = z.object({ from: day.optional(), to: day.optional(), subject: z.enum(SUBJECTS).optional() });
const historyQuery = summaryQuery.extend({
  source: z.enum(['homework', 'practice', 'added']).optional(), result: z.enum(['right', 'wrong', 'saved']).optional(), skill: z.string().max(80).optional(),
  knowledgeId: z.coerce.number().int().positive().optional(), variant: z.enum(TRANSFER_VARIANTS).optional(),
  page: z.coerce.number().int().min(1).default(1), size: z.coerce.number().int().min(1).max(100).default(20),
});
const bodyOf = (figures: boolean) => z.object({ checkId: z.string().uuid().optional(), attempts: z.array(figures ? attempt : attemptBase).min(1).max(50) });
type Inputs = z.infer<ReturnType<typeof bodyOf>>['attempts'];

// A picture-like key that is not the staged-ref `figure` contract is rejected, never silently dropped (plan C).
const foreignFigure = (raw: unknown): boolean => {
  const list = (raw as { attempts?: unknown } | null)?.attempts;
  return Array.isArray(list) && list.some(hasForeignFigureKey);
};

// Attempts, their figure links and topic links commit together; a bad ref was already rejected before this runs.
const commitAttempts = (db: Db, inputs: Inputs, list: ReturnType<typeof toAttempt>[], resolved: (Resolved | undefined)[]) => {
  db.exec('BEGIN');
  try {
    saveAttempts(db, list);
    list.filter(a => a.err === 'review').forEach(a => markReview(db, a.id, a.ts));
    linkAll(db, list.map((a) => a.id), resolved);
    inputs.forEach(({ knowledgeId }, i) => { if (knowledgeId) setLink(db, list[i].id, knowledgeId, true); });
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
};

// One page of 答题记录. Without FIGURES_ENABLED its rows carry no `figure` and nothing is healed or touched.
const historyPage = (deps: ServerDeps, query: unknown) => {
  const { page, size, knowledgeId, ...filter } = historyQuery.parse(query);
  const attempts = knowledgeId ? forTopicWithSaved(deps.db, deps.figures, knowledgeId) : listAttemptsWithSaved(deps.db, deps.figures);
  const figures = deps.figures.enabled;
  const history = attemptHistory(attempts, filter, { page, size }, figures, explainedCounts(deps.db));
  return { ...history, rows: attachPhotos(deps.db, withTopics(deps.db, deps.figures.heal(deps.db, deps.config.dataDir, history.rows))) };
};

export const memoryRoutes = (app: FastifyInstance, deps: ServerDeps, checks?: CheckStore) => {
  attemptManagementRoutes(app, deps);
  addedQuestionRoutes(app, deps);
  explainedListRoutes(app, deps.db, summaryQuery);
  creationRoute(app, deps, checks);
  app.get('/api/summary', async (req, reply) => {
    try { return summarize(listAttempts(deps.db, deps.figures), new Date(), summaryQuery.parse(req.query), topicLookup(deps.db)); } catch (e) { return sendError(reply, e); }
  });
  app.get('/api/attempts', async (req, reply) => {
    try { return historyPage(deps, req.query); } catch (e) { return sendError(reply, e); }
  });
};

const hydrateAttempts = async (checks: CheckStore | undefined, id: string, inputs: Inputs): Promise<Inputs | null> => {
  const marked = await checks?.get(id)?.marked;
  if (!marked) return null;
  const full = homeworkAttempts(marked.sheet);
  if (inputs.length !== full.length || inputs.some((it, i) => it.question !== full[i].question || it.student !== full[i].student)) return null;
  return inputs.map((it, i) => ({ ...it, ...full[i] }));
};

const creationRoute = (app: FastifyInstance, deps: ServerDeps, checks?: CheckStore) => {
  app.post('/api/attempts', async (req, reply) => {
    try {
      if (foreignFigure(req.body)) return reply.code(400).send({ code: 'figure_payload_rejected', message: 'Attach a figure only through a staged ref: POST /api/figures, then figure: { ref, occ }.' });
      const now = new Date();
      const figures = deps.figures.enabled;
      const { attempts, checkId } = bodyOf(figures).parse(req.body);
      const inputs = checkId ? await hydrateAttempts(checks, checkId, attempts) : attempts;
      if (!inputs) return reply.code(400).send({ code: 'check_expired', message: '这次批改已过期，请重新检查照片。' });
      const resolved = deps.figures.resolve(deps.db, inputs, now);
      const list = inputs.map((a) => toAttempt(a, now, newId()));
      commitAttempts(deps.db, inputs, list, resolved);
      tryLinkPhotos(deps.db, deps.config.dataDir, (f, m) => req.log.warn(f, m), deps.figures);
      return { saved: list.length };
    } catch (e) { return sendError(reply, e); }
  });
};
