// Diary API for the 今天 tab: GET /api/diary and PUT /api/diary/:day. Diary text is never logged; only 409 too_long returns stored text for the conflict message.
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { getDiaryRange, MAX_DIARY_LENGTH, putDiaryDay } from '../diary/store';
import type { AppDeps } from '../deps';
import { daySpan, isDay } from '../tasks/days';

const MAX_RANGE_DAYS = 62;
const daySchema = z.string().refine(isDay);

const rangeSchema = z.object({ from: daySchema, to: daySchema }).strict()
  .refine((q) => q.from <= q.to && daySpan(q.from, q.to) <= MAX_RANGE_DAYS);

const putBodySchema = z.object({
  text: z.string().max(MAX_DIARY_LENGTH),
  base: z.number().int().min(0),
  writer: z.string().min(1).max(128),
  seq: z.number().int().min(1),
}).strict();

const badRequest = (reply: FastifyReply) => reply.code(400).send({ code: 'bad_request' });

export const diaryRoutes = (app: FastifyInstance, deps: AppDeps) => {
  app.get('/api/diary', async (req, reply) => {
    const parsed = rangeSchema.safeParse(req.query);
    if (!parsed.success) return badRequest(reply);
    return getDiaryRange(deps.db, parsed.data.from, parsed.data.to);
  });

  app.put<{ Params: { day: string } }>('/api/diary/:day', async (req, reply) => {
    if (!isDay(req.params.day)) return badRequest(reply);
    const parsed = putBodySchema.safeParse(req.body);
    if (!parsed.success) return badRequest(reply);
    const outcome = putDiaryDay(deps.db, req.params.day, parsed.data);
    if (!outcome.ok) return reply.code(409).send({ code: outcome.code, text: outcome.text, version: outcome.version });
    return outcome.value;
  });
};
