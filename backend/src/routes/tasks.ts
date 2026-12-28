// Tasks API for the 今天 tab: GET /api/tasks, POST /api/tasks, PATCH /api/tasks/:id,
// POST /api/tasks/:id/delete, PUT /api/tasks/:id/days/:day. Never logs titles or notes.
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { ServerDeps } from '../figures/feature';
import { removePhotosSafe } from '../photos/store';
import { taskPhotoRoutes } from './task-photos';
import {
  TASK_DIFFICULTIES,
  TASK_REPEATS,
  TASK_SUBJECTS,
  daySpan,
  isDay,
  isValidRule,
  weekdaysToMask,
} from '../tasks/days';
import {
  applyDeleteTask,
  applyEditTask,
  createTaskSeries,
  listTasksInRange,
  putTaskDay,
  type StoreOutcome,
} from '../tasks/store';

const MAX_RANGE_DAYS = 62;
const daySchema = z.string().refine(isDay);
const weekdaysSchema = z.array(z.number().int().min(1).max(7)).max(7);

const rangeSchema = z.object({ from: daySchema, to: daySchema }).strict()
  .refine((q) => q.from <= q.to && daySpan(q.from, q.to) <= MAX_RANGE_DAYS);

const createSchema = z.object({
  title: z.string().trim().min(1).max(60),
  subject: z.enum(TASK_SUBJECTS),
  detail: z.string().max(200).default(''),
  repeat: z.enum(TASK_REPEATS),
  weekdays: weekdaysSchema.default([]),
  startDay: daySchema,
  endDay: daySchema.nullable().optional(),
}).strict().refine((b) => isValidRule({
  repeat: b.repeat,
  weekdays: weekdaysToMask(b.weekdays),
  startDay: b.startDay,
  endDay: b.endDay ?? null,
}));

const patchSchema = z.object({
  day: daySchema,
  scope: z.enum(['day', 'onward']),
  title: z.string().trim().min(1).max(60).optional(),
  subject: z.enum(TASK_SUBJECTS).optional(),
  detail: z.string().max(200).optional(),
  repeat: z.enum(TASK_REPEATS).optional(),
  weekdays: weekdaysSchema.optional(),
  startDay: daySchema.optional(),
  endDay: daySchema.nullable().optional(),
}).strict().refine((b) => Object.keys(b).some((k) => k !== 'day' && k !== 'scope'));

const deleteSchema = z.object({ day: daySchema, scope: z.enum(['day', 'onward']) }).strict();

const putDaySchema = z.object({
  done: z.boolean().optional(),
  minutes: z.number().int().min(1).max(600).nullable().optional(),
  difficulty: z.enum(TASK_DIFFICULTIES).nullable().optional(),
  note: z.string().max(1000).optional(),
}).strict().refine((b) => Object.keys(b).length > 0);

const badRequest = (reply: FastifyReply) => reply.code(400).send({ code: 'bad_request' });

const sendOutcome = <T,>(reply: FastifyReply, outcome: StoreOutcome<T>) => {
  if (outcome.ok) return outcome.value;
  const status = outcome.code === 'not_found' ? 404 : outcome.code === 'not_on_day' ? 409 : 400;
  return reply.code(status).send({ code: outcome.code });
};

const toTaskPatch = (b: z.infer<typeof patchSchema>) => ({
  ...(b.title !== undefined ? { title: b.title } : {}),
  ...(b.subject !== undefined ? { subject: b.subject } : {}),
  ...(b.detail !== undefined ? { detail: b.detail } : {}),
  ...(b.repeat !== undefined ? { repeat: b.repeat } : {}),
  ...(b.weekdays !== undefined ? { weekdays: weekdaysToMask(b.weekdays) } : {}),
  ...(b.startDay !== undefined ? { startDay: b.startDay } : {}),
  ...(b.endDay !== undefined ? { endDay: b.endDay } : {}),
});

const registerReadCreate = (app: FastifyInstance, deps: ServerDeps) => {
  app.get('/api/tasks', async (req, reply) => {
    const parsed = rangeSchema.safeParse(req.query);
    if (!parsed.success) return badRequest(reply);
    return listTasksInRange(deps.db, parsed.data.from, parsed.data.to);
  });
  app.post('/api/tasks', async (req, reply) => {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) return badRequest(reply);
    const b = parsed.data;
    return sendOutcome(reply, createTaskSeries(deps.db, {
      title: b.title, subject: b.subject, detail: b.detail,
      repeat: b.repeat, weekdays: weekdaysToMask(b.weekdays), startDay: b.startDay, endDay: b.endDay ?? null,
    }));
  });
};

const deleteHandler = (deps: ServerDeps) => async (req: { params: { id: string }; body: unknown; log: { warn: (f: object, m: string) => void } }, reply: FastifyReply) => {
  const parsed = deleteSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(reply);
  const outcome = applyDeleteTask(deps.db, deps.figures, req.params.id, parsed.data.day, parsed.data.scope);
  if (!outcome.ok) return sendOutcome(reply, outcome);
  removePhotosSafe(deps.config.dataDir, outcome.value.orphans, (f, m) => req.log.warn(f, m));
  return { deleted: true };
};

const registerMutate = (app: FastifyInstance, deps: ServerDeps) => {
  app.patch<{ Params: { id: string } }>('/api/tasks/:id', async (req, reply) => {
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) return badRequest(reply);
    return sendOutcome(reply, applyEditTask(deps.db, req.params.id, parsed.data.day, parsed.data.scope, toTaskPatch(parsed.data)));
  });
  app.post<{ Params: { id: string } }>('/api/tasks/:id/delete', deleteHandler(deps));
  app.put<{ Params: { id: string; day: string } }>('/api/tasks/:id/days/:day', async (req, reply) => {
    if (!isDay(req.params.day)) return badRequest(reply);
    const parsed = putDaySchema.safeParse(req.body);
    if (!parsed.success) return badRequest(reply);
    return sendOutcome(reply, putTaskDay(deps.db, req.params.id, req.params.day, parsed.data));
  });
};

export const taskRoutes = (app: FastifyInstance, deps: ServerDeps) => {
  registerReadCreate(app, deps);
  registerMutate(app, deps);
  taskPhotoRoutes(app, deps);
};
