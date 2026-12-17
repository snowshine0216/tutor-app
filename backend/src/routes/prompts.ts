// Saved custom worksheet prompts API: GET /api/prompts, POST /api/prompts, DELETE /api/prompts/:id.
import { SUBJECTS } from '@tutor/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../deps';
import { deleteSavedPrompt, listSavedPrompts, saveCustomPrompt } from '../memory/prompts';

const bodySchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  name: z.string().trim().min(1).max(80),
  prompt: z.string().trim().min(1).max(5000),
  subject: z.union([z.enum(SUBJECTS), z.literal('')]).default(''),
});

export const promptRoutes = (app: FastifyInstance, deps: AppDeps) => {
  app.get('/api/prompts', async () => ({ prompts: listSavedPrompts(deps.db) }));
  app.post('/api/prompts', async (req, reply) => {
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ code: 'bad_request', issues: parsed.error.issues });
    return saveCustomPrompt(deps.db, parsed.data);
  });
  app.delete('/api/prompts/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!deleteSavedPrompt(deps.db, id)) return reply.code(404).send({ code: 'not_found' });
    return { deleted: true };
  });
};
