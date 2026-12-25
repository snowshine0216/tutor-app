import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { isVisual } from '@tutor/shared';
import { askLesson, assessTurn, publicLesson, questionAt, readLesson, type Conversation } from '../brain/reading';
import type { ServerDeps } from '../figures/feature';
import { needsHelp } from '../brain/reading-intent';
import { figuresOf, recordTurn } from '../memory/reading';
import { notePicker } from '../brain/pick';
import { listKnowledge } from '../memory/knowledge';
import { explainContext } from '../memory/note-prompt';
import { QUESTION_PICK_MS, questionNotes } from '../memory/question-notes';
import { brainDeps, unavailable } from './grade';

const photo = z.object({
  image: z.string().min(1), mime: z.enum(['image/jpeg', 'image/png']).default('image/jpeg'),
  focus: z.string().trim().max(100).default(''),
});

type Pages = Map<string, Conversation>;
type Handler = (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>;

// A reading question's position is its occurrence id (D71): the server records them so crops can be staged for them.
const recordLessonOccurrences = (deps: ServerDeps, lesson: Conversation['lesson']) =>
  deps.figures.record(deps.db, lesson.id, lesson.questions.map((q) => ({ occ: q.n, n: q.n, part: '', question: q.sentence, visual: isVisual(q.figure) })));

const practicePicker = (deps: ServerDeps, ref: string) => () => {
  try { return notePicker(brainDeps(deps, 'practice'), ref, { limitMs: QUESTION_PICK_MS, totalMs: QUESTION_PICK_MS }); }
  catch { return undefined; }
};

const notesOf = (deps: ServerDeps, context: Conversation, n?: number) => () => {
  const current = questionAt(context.lesson, n);
  const item = { key: String(current.n), subject: context.lesson.subject, question: current.sentence, options: current.options };
  return questionNotes(context.notes ?? new Map(), { entries: () => listKnowledge(deps.db), picker: practicePicker(deps, context.lesson.id) }, item)
    .then((chosen) => explainContext([chosen]));
};

const readPhoto = (deps: ServerDeps, conversations: Pages): Handler => async (req, reply) => {
  try {
    const { image, mime, focus } = photo.parse(req.body);
    const lesson = await readLesson(brainDeps(deps, 'grading'), { base64: image, mime }, focus);
    if (conversations.size >= 32) conversations.delete(conversations.keys().next().value!);
    conversations.set(lesson.id, { lesson, turns: [], recorded: new Map(), solved: new Map(), notes: new Map() });
    recordLessonOccurrences(deps, lesson);
    return { ...publicLesson(lesson), features: { figures: deps.figures.enabled } }; // D66: the answer key stays on the server
  } catch (e) { return unavailable(reply, e); }
};

const review = (deps: ServerDeps, conversations: Pages): Handler => async (req, reply) => {
  try {
    const { id, n, figure } = deps.figures.schemas.review.parse(req.body);
    const page = conversations.get(id);
    if (!page?.lesson.questions.some(q => q.n === n)) return reply.code(404).send({ code: 'expired' });
    const mistake = recordTurn(deps.db, figuresOf(deps), page, n, { kind: 'review' }, new Date(), figure);
    // Nothing was recorded (for example the attempt was deleted): say so, so the page can offer a retry.
    if (!mistake) return reply.code(409).send({ saved: false, code: 'not_recorded', retryable: true });
    return { saved: true, id, mistake, features: { figures: deps.figures.enabled } };
  } catch (e) { return unavailable(reply, e); }
};

const ask = (deps: ServerDeps, conversations: Pages): Handler => async (req, reply) => {
  try {
    const { id, question, n, order, figure } = deps.figures.schemas.followup.parse(req.body);
    const context = conversations.get(id);
    if (!context) return reply.code(404).send({ code: 'expired' });
    const assessment = assessTurn(context, question, n);
    const mistake = recordTurn(deps.db, figuresOf(deps), context, questionAt(context.lesson, n).n, assessment.kind === 'verdict'
      ? { kind: 'answer', ...assessment.verdict } : { kind: needsHelp(question) ? 'help' : 'ignore' }, new Date(), figure);
    const result = await askLesson(brainDeps(deps, 'grading'), context, question, notesOf(deps, context, n), n, order, assessment);
    conversations.set(id, { ...context, turns: [...context.turns.slice(-5), { n: questionAt(context.lesson, n).n, question, ...result }] });
    return { ...result, features: { figures: deps.figures.enabled }, ...(mistake ? { mistake } : {}) };
  } catch (e) { return unavailable(reply, e); }
};

export const readingRoutes = (app: FastifyInstance, deps: ServerDeps) => {
  // Separate tabs and children never share a "last photo". Keep only text in the active window.
  const conversations: Pages = new Map();
  app.post('/api/read', readPhoto(deps, conversations));
  app.post('/api/read/review', review(deps, conversations));
  app.post('/api/read/ask', ask(deps, conversations));
  return (id: string) => conversations.get(id);
};
