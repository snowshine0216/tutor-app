// Task sections and ordering routes: /api/task-sections* and PUT /api/tasks/order (T192).
// Never logs section names or task titles.
import { isValidSectionName } from '@tutor/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { ServerDeps } from '../figures/feature';
import {
  createTaskSection,
  deleteTaskSection,
  listTaskSections,
  renameTaskSection,
  reorderTasks,
  type SectionOutcome,
} from '../tasks/sections-store';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidSchema = z.string().regex(UUID_RE);
const sectionNameSchema = z.string().trim().min(1).max(30).refine(isValidSectionName);

const createSectionSchema = z.object({ id: uuidSchema.optional(), name: sectionNameSchema }).strict();
const renameSectionSchema = z.object({ name: sectionNameSchema }).strict();
const orderSchema = z.object({
  sectionId: uuidSchema.nullable(),
  orderedIds: z.array(uuidSchema).min(1).max(500).refine((ids) => new Set(ids).size === ids.length),
  movedId: uuidSchema.optional(),
}).strict();

const badRequest = (reply: FastifyReply) => reply.code(400).send({ code: 'bad_request' });

const sendSectionOutcome = <T,>(reply: FastifyReply, out: SectionOutcome<T>) => {
  if (out.ok) return out.value;
  const status = out.code === 'not_found' ? 404 : out.code === 'duplicate_name' ? 409 : 400;
  return reply.code(status).send({ code: out.code });
};

const registerSectionCrud = (app: FastifyInstance, deps: ServerDeps) => {
  app.get('/api/task-sections', async () => ({ sections: listTaskSections(deps.db) }));
  app.post('/api/task-sections', async (req, reply) => {
    const parsed = createSectionSchema.safeParse(req.body);
    if (!parsed.success) return badRequest(reply);
    return sendSectionOutcome(reply, createTaskSection(deps.db, parsed.data.name, parsed.data.id));
  });
  app.patch<{ Params: { id: string } }>('/api/task-sections/:id', async (req, reply) => {
    const parsed = renameSectionSchema.safeParse(req.body);
    if (!parsed.success) return badRequest(reply);
    return sendSectionOutcome(reply, renameTaskSection(deps.db, req.params.id, parsed.data.name));
  });
  app.delete<{ Params: { id: string } }>('/api/task-sections/:id', async (req, reply) =>
    sendSectionOutcome(reply, deleteTaskSection(deps.db, req.params.id)));
};

const registerOrderRoute = (app: FastifyInstance, deps: ServerDeps) => {
  app.put('/api/tasks/order', async (req, reply) => {
    const parsed = orderSchema.safeParse(req.body);
    if (!parsed.success) return badRequest(reply);
    const { sectionId, orderedIds, movedId } = parsed.data;
    return sendSectionOutcome(reply, reorderTasks(deps.db, sectionId, orderedIds, movedId));
  });
};

export const taskSectionRoutes = (app: FastifyInstance, deps: ServerDeps) => {
  registerSectionCrud(app, deps);
  registerOrderRoute(app, deps);
};
