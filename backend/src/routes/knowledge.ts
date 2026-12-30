import { setLink, withStats } from '../memory/links';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { KNOWLEDGE_TERMS, LEARNING_STATES, NOTE_LIMITS, SUBJECTS } from '@tutor/shared';
import type { ServerDeps } from '../figures/feature';
import { knowledgePage, saveKnowledge } from '../memory/knowledge';

const subject = z.enum(SUBJECTS);
const state = z.enum(LEARNING_STATES);
const term = z.enum(KNOWLEDGE_TERMS);
const id = z.number().int().positive();
const query = z.object({
  id: z.coerce.number().pipe(id).optional(), page: z.coerce.number().int().min(1).max(1e7).default(1),
  state: state.optional(), subject: subject.optional(), term: term.optional(), learnedOn: z.iso.date().optional(), q: z.string().trim().max(5000).optional(),
});
const body = z.object({
  subject, state, id: id.optional(), learnedOn: z.iso.date().optional(), term: term.optional(),
  topic: z.string().trim().min(1).max(NOTE_LIMITS.topic),
  note: z.string().max(NOTE_LIMITS.note).default(''), pitfalls: z.string().max(NOTE_LIMITS.pitfalls).optional(),
  suggested: z.boolean().default(false),
}).refine(k => !(k.id && k.suggested));

export const knowledgeRoutes = (app: FastifyInstance, { db, figures }: ServerDeps) => {
  app.get('/api/knowledge', async (req, reply) => {
    const parsed = query.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ code: 'bad_request' });
    const page = knowledgePage(db, parsed.data);
    return { ...page, entries: withStats(db, figures, page.entries) };
  });
  app.post('/api/knowledge/link', async (req, reply) => {
    const change = z.object({ attemptId: z.string().min(1), knowledgeId: id, linked: z.boolean() }).safeParse(req.body);
    if (!change.success || !setLink(db, change.data.attemptId, change.data.knowledgeId, change.data.linked)) {
      return reply.code(400).send({ code: 'invalid_link' });
    }
    return { saved: true };
  });
  app.post('/api/knowledge', async (req, reply) => {
    const parsed = body.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ code: 'bad_request' });
    const saved = saveKnowledge(db, parsed.data, parsed.data.suggested, Date.now());
    if (saved === 'missing') return reply.code(404).send({ code: 'missing' });
    if (saved === 'duplicate') return reply.code(409).send({ code: 'duplicate' });
    return saved;
  });
};
