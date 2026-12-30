// POST /api/explain (D27): explanations for the wrong / blank items after the marks are shown.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { SUBJECTS } from '@tutor/shared';
import type { ServerDeps } from '../figures/feature';
import { explainSheet } from '../memory/explain-notes';
import { listKnowledge } from '../memory/knowledge';
import { loadProfile } from '../settings/profile';
import { brainDeps, unavailable } from './grade';

const body = z.object({
  worksheetId: z.string().max(80), subject: z.enum(SUBJECTS),
  items: z.array(z.object({
    question: z.string().max(600), student: z.string().max(200), correct: z.string().max(200), part: z.string().max(20).optional(),
    skill: z.string().transform((s) => s.slice(0, 200)).optional(), knowledgeId: z.number().int().positive().optional(),
    options: z.array(z.string().transform((s) => s.slice(0, 200))).max(10).optional(),
  })).min(1).max(30),
});

export const explainRoutes = (app: FastifyInstance, deps: ServerDeps) => {
  app.post('/api/explain', async (req, reply) => {
    try {
      const b = body.parse(req.body);
      const profile = loadProfile(deps.db, deps.gradePacks);
      const d = brainDeps(deps, 'practice', profile);
      const { explanations } = await explainSheet(d, { entries: listKnowledge(deps.db), ...b });
      return { items: explanations };
    } catch (e) { return unavailable(reply, e); }
  });
};
