import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { SUBJECTS } from '@tutor/shared';
import type { ServerDeps } from '../figures/feature';
import { makePractice } from '../brain/practice';
import { makeWorksheet } from '../brain/worksheet';
import { listKnowledge } from '../memory/knowledge';
import { listAttempts } from '../memory/attempts';
import { linkedMistakes, topicLookup } from '../memory/links';
import { brainDeps, unavailable } from './grade';

const body = z.object({
  subject: z.enum(SUBJECTS), skill: z.string().trim().min(1).max(80),
  question: z.string().max(600).optional(), student: z.string().max(200).optional(), correct: z.string().max(200).optional(),
  focus: z.string().trim().min(1).max(20000).optional(),
  mistakes: z.array(z.object({ question: z.string().max(600), student: z.string().max(200).optional(), correct: z.string().max(200).optional() }))
    .max(50).optional(),
  attemptIds: z.array(z.string().max(100)).max(50).optional(),
  knowledgeId: z.number().int().positive().optional(),
  knowledgeIds: z.array(z.number().int().positive()).min(1).max(50).optional(),
  count: z.number().int().min(1).max(50).optional(),
  difficulty: z.enum(['basic', 'medium', 'challenge', 'progressive']).optional(),
  requirements: z.string().max(5000).optional(),
  includeSummary: z.boolean().optional(), includeHints: z.boolean().optional(), includeExamples: z.boolean().optional(),
  usePitfalls: z.boolean().optional(), useMistakes: z.boolean().optional(), useMethods: z.boolean().optional(),
});

export const practiceRoutes = (app: FastifyInstance, deps: ServerDeps) => {
  app.post('/api/practice', async (req, reply) => {
    try {
      const data = body.parse(req.body);
      if (data.mistakes?.length && data.count && !data.knowledgeIds && !data.knowledgeId) {
        const ids = new Set(data.attemptIds);
        const lookup = topicLookup(deps.db);
        const linked = listAttempts(deps.db, deps.figures).filter(a => ids.has(a.id) && !a.deleted && a.subject === data.subject).flatMap(lookup);
        const entries = [...new Map(linked.map(k => [k.id, k])).values()];
        const extra = data.useMistakes && entries.length ? linkedMistakes(deps.db, deps.figures, entries)
          .filter(m => !data.mistakes?.some(s => s.question === m.question)).slice(0, 3) : [];
        const topic = { topic: data.skill,
          note: entries.map(k => k.note).filter(Boolean).join('。').slice(0, 5000),
          pitfalls: entries.map(k => k.pitfalls).filter(Boolean).join('。').slice(0, 5000) };
        const sources = [...data.mistakes, ...extra.map(({ question, student, correct }) => ({ question, student, correct }))];
        return await makeWorksheet(brainDeps(deps, 'practice'), [topic], data, sources);
      }
      if (!data.knowledgeIds) {
        const entry = data.knowledgeId ? listKnowledge(deps.db).find(k => k.id === data.knowledgeId && k.subject === data.subject) : undefined;
        if (data.knowledgeId && !entry) return reply.code(400).send({ code: 'bad_request' });
        const focus = entry && [entry.topic, entry.note, entry.pitfalls].filter(Boolean).join(' · ');
        const set = await makePractice(brainDeps(deps, 'practice'), focus ? { ...data, focus } : data);
        return entry ? { ...set, items: set.items.map(item => ({ ...item, knowledgeId: entry.id, topic: entry.topic.split('\n')[0].slice(0, 80) })) } : set;
      }
      const ids = [...new Set(data.knowledgeIds)];
      const all = listKnowledge(deps.db);
      const entries = ids.map(id => all.find(k => k.id === id));
      if (entries.some(k => !k || k.subject !== data.subject) || ids.length > (data.count ?? 6)) {
        return reply.code(400).send({ code: 'bad_request', message: '请选择同一科目的知识点，题目数至少等于知识点数。' });
      }
      const selected = entries.filter(k => k !== undefined);
      const mistakes = data.useMistakes ? linkedMistakes(deps.db, deps.figures, selected) : [];
      return await makeWorksheet(brainDeps(deps, 'practice'), selected, data, mistakes);
    } catch (e) { return unavailable(reply, e); }
  });
};
