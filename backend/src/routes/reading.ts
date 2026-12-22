import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { isVisual } from '@tutor/shared';
import { askLesson, assessTurn, publicLesson, questionAt, readLesson, type Conversation } from '../brain/reading';
import type { AppDeps } from '../deps';
import { needsHelp } from '../brain/reading-intent';
import { figuresOf, recordTurn } from '../memory/reading';
import { recordOccurrences } from '../figures/occurrences';
import { teachingContext } from '../memory/knowledge';
import { brainDeps, unavailable } from './grade';

const photo = z.object({
  image: z.string().min(1), mime: z.enum(['image/jpeg', 'image/png']).default('image/jpeg'),
  focus: z.string().trim().max(100).default(''),
});
const followup = z.object({
  id: z.string(),
  question: z.string().trim().min(1).max(300),
  n: z.number().int().positive().optional(),
  order: z.array(z.number().int().positive()).max(15).optional(),
  figure: z.union([z.string().min(1).max(80), z.object({ missing: z.literal(true) }).strict()]).optional(), // a ref, or { missing: true } for a known visual question with no figure; a staged crop ref for question n (POST /api/figures), checked before any write
}); // n: the question on screen (D69)

type Pages = Map<string, Conversation>;
type Handler = (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>;

// A reading question's position is its occurrence id (D71): the server records them so crops can be staged for them.
const recordLessonOccurrences = (deps: AppDeps, lesson: Conversation['lesson']) =>
  recordOccurrences(deps.db, lesson.id, lesson.questions.map((q) => ({ occ: q.n, n: q.n, part: '', question: q.sentence, visual: isVisual(q.figure) })));

const readPhoto = (deps: AppDeps, conversations: Pages): Handler => async (req, reply) => {
  try {
    const { image, mime, focus } = photo.parse(req.body);
    const context = teachingContext(deps.db, undefined, focus);
    const lesson = await readLesson(brainDeps(deps, 'grading'), { base64: image, mime }, focus, context);
    if (conversations.size >= 32) conversations.delete(conversations.keys().next().value!);
    conversations.set(lesson.id, { lesson, turns: [], recorded: new Map(), solved: new Map() });
    if (deps.config.figuresEnabled) recordLessonOccurrences(deps, lesson);
    return publicLesson(lesson); // D66: the answer key stays on the server
  } catch (e) { return unavailable(reply, e); }
};

const review = (deps: AppDeps, conversations: Pages): Handler => async (req, reply) => {
  try {
    const { id, n, figure } = followup.pick({ id: true, n: true, figure: true }).required({ id: true, n: true }).parse(req.body);
    const page = conversations.get(id);
    if (!page?.lesson.questions.some(q => q.n === n)) return reply.code(404).send({ code: 'expired' });
    const mistake = recordTurn(deps.db, page, n, { kind: 'review' }, new Date(), figure, figuresOf(deps));
    // Nothing was recorded (for example the attempt was deleted): say so, so the page can offer a retry.
    if (!mistake) return reply.code(409).send({ saved: false, code: 'not_recorded', retryable: true });
    return { saved: true, id, mistake };
  } catch (e) { return unavailable(reply, e); }
};

const ask = (deps: AppDeps, conversations: Pages): Handler => async (req, reply) => {
  try {
    const { id, question, n, order, figure } = followup.parse(req.body);
    const context = conversations.get(id);
    if (!context) return reply.code(404).send({ code: 'expired' });
    const assessment = assessTurn(context, question, n);
    const mistake = recordTurn(deps.db, context, questionAt(context.lesson, n).n, assessment.kind === 'verdict'
      ? { kind: 'answer', ...assessment.verdict } : { kind: needsHelp(question) ? 'help' : 'ignore' }, new Date(), figure, figuresOf(deps));
    const knowledge = teachingContext(deps.db, context.lesson.subject, questionAt(context.lesson, n).sentence + question);
    const result = await askLesson(brainDeps(deps, 'grading'), context, question, knowledge, n, order, assessment);
    conversations.set(id, { ...context, turns: [...context.turns.slice(-5), { n: questionAt(context.lesson, n).n, question, ...result }] });
    return { ...result, ...(mistake ? { mistake } : {}) };
  } catch (e) { return unavailable(reply, e); }
};

export const readingRoutes = (app: FastifyInstance, deps: AppDeps) => {
  // Separate tabs and children never share a "last photo". Keep only text in the active window.
  const conversations: Pages = new Map();
  app.post('/api/read', readPhoto(deps, conversations));
  app.post('/api/read/review', review(deps, conversations));
  app.post('/api/read/ask', ask(deps, conversations));
  return (id: string) => conversations.get(id);
};
