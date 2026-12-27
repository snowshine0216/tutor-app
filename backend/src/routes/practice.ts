import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { z } from 'zod';
import { problemsOf, SUBJECTS } from '@tutor/shared';
import type { ServerDeps } from '../figures/feature';
import { makePractice } from '../brain/practice';
import { makeWorksheet } from '../brain/worksheet';
import { listKnowledge } from '../memory/knowledge';
import { listAttemptsWithSaved } from '../memory/attempts';
import { linkedMistakes, topicLookup } from '../memory/links';
import { brainDeps, unavailable } from './grade';
import type { CheckStore } from '../teach/check-store';
import { sendWithKeepAlive } from './keep-alive';
import { keepAllSafe, PRACTICE_BODY_LIMIT, validatePracticePhotos } from './practice-photos';

const body = z.object({
  checkId: z.string().uuid().optional(), checkItem: z.number().int().nonnegative().optional(),
  subject: z.enum(SUBJECTS), skill: z.string().trim().min(1).max(80),
  question: z.string().max(600).optional(), student: z.string().max(200).optional(), correct: z.string().max(200).optional(),
  focus: z.string().trim().min(1).max(20000).optional(),
  mistakes: z.array(z.object({
    id: z.string().max(100).optional(),
    question: z.string().max(600), student: z.string().max(200).optional(), correct: z.string().max(200).optional(),
    saved: z.boolean().optional(),
  })).max(50).optional(),
  attemptIds: z.array(z.string().max(100)).max(50).optional(),
  photos: z.array(z.unknown()).optional(),
  knowledgeId: z.number().int().positive().optional(),
  knowledgeIds: z.array(z.number().int().positive()).min(1).max(50).optional(),
  count: z.number().int().min(1).max(50).optional(),
  difficulty: z.enum(['basic', 'medium', 'challenge', 'progressive']).optional(),
  requirements: z.string().max(5000).optional(),
  includeSummary: z.boolean().optional(), includeHints: z.boolean().optional(), includeExamples: z.boolean().optional(),
  usePitfalls: z.boolean().optional(), useMistakes: z.boolean().optional(), useMethods: z.boolean().optional(),
});

type PracticeBody = z.infer<typeof body>;
type PracticePlan = { bad: Record<string, unknown> } | { work: () => Promise<unknown> };

const mistakeWork = (deps: ServerDeps, log: FastifyBaseLogger, data: PracticeBody, attempts: ReturnType<typeof listAttemptsWithSaved>, photos: Extract<ReturnType<typeof validatePracticePhotos>, { ok: true }>['photos']) => {
  const ids = new Set(data.attemptIds);
  const lookup = topicLookup(deps.db);
  const linked = attempts.filter(a => ids.has(a.id) && !a.deleted && a.subject === data.subject).flatMap(lookup);
  const entries = [...new Map(linked.map(k => [k.id, k])).values()];
  const extra = data.useMistakes && entries.length ? linkedMistakes(deps.db, deps.figures, entries)
    .filter(m => !data.mistakes?.some(s => s.question === m.question)).slice(0, 3) : [];
  const topic = { topic: data.skill, note: entries.map(k => k.note).filter(Boolean).join('。').slice(0, 5000), pitfalls: entries.map(k => k.pitfalls).filter(Boolean).join('。').slice(0, 5000) };
  const sources = [...(data.mistakes ?? []), ...extra.map(({ question, student, correct }) => ({ question, student, correct }))];
  return () => {
    const bd = photos.length ? keepAllSafe(brainDeps(deps, 'grading'), photos, (f, m) => log.warn(f, m)) : brainDeps(deps, 'practice');
    return makeWorksheet(bd, [topic], data, sources, photos);
  };
};

const mistakePlan = (data: PracticeBody, deps: ServerDeps, log: FastifyBaseLogger): PracticePlan => {
  const attempts = listAttemptsWithSaved(deps.db, deps.figures);
  const checked = validatePracticePhotos(data.photos, data.subject, data.attemptIds ?? [], attempts, deps);
  return checked.ok ? { work: mistakeWork(deps, log, data, attempts, checked.photos) } : { bad: checked.bad };
};

const singlePlan = (data: PracticeBody, deps: ServerDeps): PracticePlan => {
  const entry = data.knowledgeId ? listKnowledge(deps.db).find(k => k.id === data.knowledgeId && k.subject === data.subject) : undefined;
  if (data.knowledgeId && !entry) return { bad: { code: 'bad_request' } };
  const focus = entry && [entry.topic, entry.note, entry.pitfalls].filter(Boolean).join(' · ');
  return { work: async () => {
    const set = await makePractice(brainDeps(deps, 'practice'), focus ? { ...data, focus } : data);
    return entry ? { ...set, items: set.items.map(item => ({ ...item, knowledgeId: entry.id, topic: entry.topic.split('\n')[0].slice(0, 80) })) } : set;
  } };
};

const knowledgePlan = (data: PracticeBody, deps: ServerDeps): PracticePlan => {
  const ids = [...new Set(data.knowledgeIds)];
  const all = listKnowledge(deps.db);
  const entries = ids.map(id => all.find(k => k.id === id));
  if (entries.some(k => !k || k.subject !== data.subject) || ids.length > (data.count ?? 6)) {
    return { bad: { code: 'bad_request', message: '请选择同一科目的知识点，题目数至少等于知识点数。' } };
  }
  const selected = entries.filter(k => k !== undefined);
  const mistakes = data.useMistakes ? linkedMistakes(deps.db, deps.figures, selected) : [];
  return { work: () => makeWorksheet(brainDeps(deps, 'practice'), selected, data, mistakes) };
};

// Judged on the request as it was sent: answers filled in from a check never turn it into another kind of practice.
const isChosen = (sent: PracticeBody): boolean => Boolean(sent.mistakes?.length && sent.count && !sent.knowledgeIds && !sent.knowledgeId);

const practicePlan = (sent: PracticeBody, data: PracticeBody, deps: ServerDeps, log: FastifyBaseLogger): PracticePlan => {
  const chosen = isChosen(sent);
  if (data.photos !== undefined && !(chosen && data.attemptIds?.length)) {
    return { bad: { code: 'bad_photo', message: '参考图片只能和选中的题目一起使用。' } };
  }
  if (chosen) return mistakePlan(data, deps, log);
  if (!data.knowledgeIds) return singlePlan(data, deps);
  return knowledgePlan(data, deps);
};

const practiceSource = async (data: PracticeBody, checks?: CheckStore): Promise<PracticeBody> => {
  const checked = data.checkId ? await checks?.get(data.checkId)?.marked : undefined;
  if (!checked) return data;
  const { items } = checked.sheet;
  if (data.checkItem !== undefined) return { ...data, correct: items[data.checkItem]?.correct_answer };
  return { ...data, mistakes: problemsOf(items).filter(p => !p.right).slice(0, 10).map(({ question, student, correct }) => ({ question, student, correct })) };
};

export const practiceRoutes = (app: FastifyInstance, deps: ServerDeps, checks?: CheckStore) => {
  app.post('/api/practice', { bodyLimit: PRACTICE_BODY_LIMIT }, async (req, reply) => {
    try {
      const sent = body.parse(req.body);
      const plan = practicePlan(sent, await practiceSource(sent, checks), deps, req.log);
      if ('bad' in plan) return reply.code(400).send(plan.bad);
      return await sendWithKeepAlive(reply, plan.work());
    } catch (e) { return unavailable(reply, e); }
  });
};
