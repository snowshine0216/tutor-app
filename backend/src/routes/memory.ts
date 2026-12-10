import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { SUBJECTS } from '@tutor/shared';
import type { AppDeps } from '../deps';
import { newId } from '../brain/call';
import { listAttempts, saveAttempts, toAttempt } from '../memory/attempts';
import { summarize } from '../memory/summary';
import { sendError } from './grade';

const attempt = z.object({
  source: z.enum(['homework', 'practice']), subject: z.enum(SUBJECTS), skill: z.string().max(80),
  question: z.string().max(600), student: z.string().max(200), correct: z.string().max(200), right: z.boolean(),
  err: z.string().max(20).default(''), level: z.number().int().min(0).max(10).optional(), worksheetId: z.string().max(80).optional(),
});
const body = z.object({ attempts: z.array(attempt).min(1).max(50) });

export const memoryRoutes = (app: FastifyInstance, deps: AppDeps) => {
  app.post('/api/attempts', async (req, reply) => {
    try {
      const now = new Date();
      const list = body.parse(req.body).attempts.map((a) => toAttempt(a, now, newId()));
      saveAttempts(deps.db, list);
      return { saved: list.length };
    } catch (e) { return sendError(reply, e); }
  });
  app.get('/api/summary', async () => summarize(listAttempts(deps.db), new Date()));
};
