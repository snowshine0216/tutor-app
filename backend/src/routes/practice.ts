import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { SUBJECTS } from '@tutor/shared';
import type { AppDeps } from '../deps';
import { makePractice } from '../brain/practice';
import { brainDeps, unavailable } from './grade';

const body = z.object({
  subject: z.enum(SUBJECTS), skill: z.string().trim().min(1).max(60),
  question: z.string().max(600).optional(), student: z.string().max(200).optional(), correct: z.string().max(200).optional(),
  focus: z.string().trim().min(1).max(600).optional(),
  mistakes: z.array(z.object({ question: z.string().max(600), student: z.string().max(200).optional(), correct: z.string().max(200).optional() }))
    .max(10).optional(),
});

export const practiceRoutes = (app: FastifyInstance, deps: AppDeps) => {
  app.post('/api/practice', async (req, reply) => {
    try {
      return await makePractice(brainDeps(deps, 'practice'), body.parse(req.body));
    } catch (e) { return unavailable(reply, e); }
  });
};
