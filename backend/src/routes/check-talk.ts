import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { applyEdits, mergeRegrade } from '@tutor/shared';
import { regrade, type GradeResult } from '../brain/grade';
import type { ServerDeps } from '../figures/feature';
import { checkStore, preparedCheck, type Check } from '../teach/check-store';
import { checkQueue, prepareCheckItem } from '../teach/check-prep';
import { checkSessions, EXPIRED } from '../teach/check-session';
import { publicCheck } from '../teach/check-view';
import { brainDeps, unavailable } from './grade';
import { sendWithKeepAlive } from './keep-alive';
import { checkRecognitionRoute } from './check-recognition';

const id = z.string().uuid();
const CHECK_GONE = { kind: 'unavailable', message: '这次批改已过期，请重新检查照片。' } as const;
const ref = z.object({ checkId: id, item: z.number().int().nonnegative(), session: id.optional() });
const event = z.discriminatedUnion('type', [
  z.object({ type: z.literal('child'), text: z.string().trim().min(1).max(500) }),
  z.object({ type: z.literal('silence'), elapsedMs: z.number().int().min(0).max(60_000) }),
  z.object({ type: z.literal('repeat') }), z.object({ type: z.literal('dont_understand') }),
  z.object({ type: z.literal('stop') }), z.object({ type: z.literal('reveal_answer'), via: z.literal('tap') }),
]);

const recheck = async (deps: ServerDeps, sheet: GradeResult, edits: Record<string, string>): Promise<GradeResult> => {
  const { items, redo } = applyEdits(sheet.items, edits);
  if (!redo.length) return { ...sheet, items };
  const marked = await regrade(brainDeps(deps, 'grading'), { worksheetId: sheet.worksheetId, items: redo })
    .then(r => mergeRegrade(items, r)).catch(() => items);
  return { ...sheet, items: marked };
};

type Store = ReturnType<typeof checkStore>;
type Queue = ReturnType<typeof checkQueue>;
type Sessions = ReturnType<typeof checkSessions>;

const prepare = (deps: ServerDeps, enqueue: Queue, sheet: GradeResult) => preparedCheck(sheet, (index, put) => {
  const work = () => prepareCheckItem(deps, () => brainDeps(deps, 'practice'), sheet.subject, sheet.worksheetId, sheet.items[index]);
  enqueue(async () => put(await work()));
});

// The same readings share one marking. Changed readings are marked again: the first reply may never have reached her.
const markOnce = (deps: ServerDeps, enqueue: Queue, check: Check, edits: Record<string, string>) => {
  const readings = JSON.stringify(edits);
  if (!check.marked || check.readings !== readings) {
    check.readings = readings;
    check.marked = recheck(deps, check.sheet, edits).then(sheet => prepare(deps, enqueue, sheet));
  }
  return check.marked;
};

const confirmRoute = (app: FastifyInstance, deps: ServerDeps, store: Store, enqueue: Queue) => {
  app.post('/api/check/confirm', async (req, reply) => {
    try {
      const { checkId, edits } = z.object({ checkId: id, edits: z.record(z.string().regex(/^\d+$/), z.string().max(200)) }).parse(req.body);
      const check = store.get(checkId);
      if (!check) return reply.code(404).send({ message: '这次批改已过期，请重新检查照片。' });
      return await sendWithKeepAlive(reply, markOnce(deps, enqueue, check, edits).then(({ sheet }) => publicCheck(sheet, checkId, true)));
    } catch (e) { return unavailable(reply, e); }
  });
};

const sessionRoutes = (app: FastifyInstance, store: Store, sessions: Sessions) => {
  app.post('/api/check/talk/start', async (req, reply) => {
    try {
      const { checkId, item } = ref.parse(req.body);
      const check = await store.get(checkId)?.marked;
      return check ? sessions.start(checkId, check, item) : CHECK_GONE;
    } catch (e) { return unavailable(reply, e); }
  });
  app.post('/api/check/talk/event', async (req, reply) => {
    try {
      const { checkId, item, session, event: input } = ref.extend({ event }).parse(req.body);
      const check = await store.get(checkId)?.marked;
      return check ? sessions.send(checkId, check, item, session, input) : EXPIRED;
    } catch (e) { return unavailable(reply, e); }
  });
};

export const checkTalkRoutes = (app: FastifyInstance, deps: ServerDeps) => {
  const store = checkStore();
  const sessions = checkSessions(deps);
  app.addHook('onClose', async () => sessions.close());
  confirmRoute(app, deps, store, checkQueue());
  sessionRoutes(app, store, sessions);
  checkRecognitionRoute(app, deps, sessions);
  return store;
};
