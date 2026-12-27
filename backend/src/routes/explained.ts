import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { notesOnlyReply, type KeyedLesson, type KeyedQuestion } from '../brain/reading';
import type { ServerDeps } from '../figures/feature';
import { deleteExplanation, explanationsPage, recordExplanation } from '../memory/explained';
import { itemFigure } from '../memory/reading';
import type { Db } from '../store/db';
import { sendError } from './brain-errors';

const tap = z.object({ id: z.string(), n: z.number().int().positive() });
const pageNumber = z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const decimalId = z.string().regex(/^[1-9]\d*$/).transform(Number).refine(n => Number.isSafeInteger(n) && n >= 1);
const listPage = z.object({ page: pageNumber.default(1) });

const pageQuestion = (db: Db, figures: ServerDeps['figures'], lesson: KeyedLesson, id: string, now: Date) =>
  (question: KeyedQuestion) => ({
    n: question.n, subject: lesson.subject, question: question.sentence,
    figure: itemFigure(figures.reading(db, question, id, now), lesson.source),
  });

export const explainReadingRoute = (app: FastifyInstance, { db, figures }: ServerDeps, find: (id: string) => KeyedLesson | undefined) => {
  app.post('/api/read/explained', async (req, reply) => {
    try {
      const { id, n } = tap.parse(req.body);
      const lesson = find(id);
      if (lesson && !lesson.questions.length) return reply.code(422).send({ code: 'no_questions', message: notesOnlyReply(lesson) });
      const q = lesson?.questions.find(q => q.n === n);
      if (!lesson || !q) return reply.code(404).send({ code: 'expired' });
      const now = new Date();
      const position = pageQuestion(db, figures, lesson, id, now);
      const peers = lesson.questions.filter(other => other.n !== n).map(position);
      const count = recordExplanation(db, { id, n }, position(q), now, () => peers);
      return { saved: true, count };
    } catch (error) { return sendError(reply, error); }
  });
};

export const explainedListRoutes = (app: FastifyInstance, db: Db, filters: z.ZodType<Parameters<typeof explanationsPage>[1]>) => {
  app.get('/api/explained', async (req, reply) => {
    try { return explanationsPage(db, filters.parse(req.query), listPage.parse(req.query).page); }
    catch (error) { return sendError(reply, error); }
  });
  app.delete<{ Params: { id: string } }>('/api/explained/:id', async (req, reply) => {
    const id = decimalId.safeParse(req.params.id);
    if (!id.success) return reply.code(400).send({ code: 'bad_request' });
    if (!deleteExplanation(db, id.data)) return reply.code(404).send({ code: 'not_found' });
    return { deleted: true };
  });
};
