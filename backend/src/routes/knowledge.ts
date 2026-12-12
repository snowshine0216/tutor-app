import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { LEARNING_STATES, SUBJECTS } from '@tutor/shared';
import type { AppDeps } from '../deps';
import { listKnowledge, saveKnowledge } from '../memory/knowledge';

const body = z.object({
  subject: z.enum(SUBJECTS), topic: z.string().trim().min(1).max(400),
  note: z.string().trim().max(160).default(''), state: z.enum(LEARNING_STATES),
  suggested: z.boolean().default(false),
});

export const knowledgeRoutes = (app: FastifyInstance, { db }: AppDeps) => {
  app.get('/api/knowledge', async () => ({ entries: listKnowledge(db) }));
  app.post('/api/knowledge', async (req, reply) => {
    const parsed = body.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ code: 'bad_request' });
    return saveKnowledge(db, parsed.data, parsed.data.suggested, Date.now());
  });
};
