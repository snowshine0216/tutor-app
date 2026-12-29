// Task worksheet photo routes: POST /api/tasks/:id/days/:day/photos and DELETE /api/tasks/:id/days/:day/photos/:name.
// Never sends photos to a model and never logs titles or notes.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ServerDeps } from '../figures/feature';
import { decodeJpeg, uploadBody } from '../photos/decode';
import { photoName, putPhoto, removePhotosSafe, validPhotoName } from '../photos/store';
import { isDay, isTaskOnDay } from '../tasks/days';
import {
  MAX_TASK_PHOTOS, cleanupFailedTaskUpload, countTaskPhotos,
  hasTaskPhoto, hasTaskPhotoFile, listTaskPhotos, removeTaskPhotoRow,
} from '../tasks/photos';
import { getTaskDay, getTaskSeries, inTaskTx } from '../tasks/store';

type UploadParams = { id: string; day: string };
type DeleteParams = { id: string; day: string; name: string };
type TxRes = { ok: true; photos: { name: string; url: string }[] } | { ok: false; status: number; code: string };

const checkUploadTarget = (deps: ServerDeps, id: string, day: string): { status: number; code: string } | null => {
  const target = getTaskSeries(deps.db, id);
  if (!target) return { status: 404, code: 'not_found' };
  const rec = getTaskDay(deps.db, id, day);
  if (!isTaskOnDay(target, day, rec, hasTaskPhoto(deps.db, id, day))) return { status: 409, code: 'not_on_day' };
  return null;
};

const insertInTx = (deps: ServerDeps, id: string, day: string, file: string): TxRes =>
  inTaskTx(deps.db, () => {
    const miss = checkUploadTarget(deps, id, day);
    if (miss) return { ok: false, ...miss };
    if (hasTaskPhotoFile(deps.db, id, day, file)) return { ok: true, photos: listTaskPhotos(deps.db, id, day) };
    if (countTaskPhotos(deps.db, id, day) >= MAX_TASK_PHOTOS) return { ok: false, status: 409, code: 'too_many_photos' };
    deps.db.prepare('INSERT INTO task_photos (series_id, day, file, added) VALUES (?, ?, ?, ?)').run(id, day, file, Date.now());
    return { ok: true, photos: listTaskPhotos(deps.db, id, day) };
  });

const saveTaskUpload = (deps: ServerDeps, id: string, day: string, file: string, warn: (f: object, m: string) => void): TxRes => {
  try {
    const res = insertInTx(deps, id, day, file);
    if (!res.ok) cleanupFailedTaskUpload(deps.db, deps.figures, deps.config.dataDir, file, warn);
    return res;
  } catch (e) {
    cleanupFailedTaskUpload(deps.db, deps.figures, deps.config.dataDir, file, warn);
    throw e;
  }
};

const uploadHandler = (deps: ServerDeps) => async (req: FastifyRequest<{ Params: UploadParams }>, reply: FastifyReply) => {
  const { id, day } = req.params;
  if (!isDay(day)) return reply.code(400).send({ code: 'bad_request' });
  const parsed = uploadBody.safeParse(req.body);
  if (!parsed.success) return reply.code(400).send({ code: 'bad_image' });
  const miss = checkUploadTarget(deps, id, day);
  if (miss) return reply.code(miss.status).send({ code: miss.code });
  const decoded = decodeJpeg(parsed.data.image);
  if (!decoded.ok) return reply.code(decoded.status).send({ code: decoded.code });
  const name = photoName(decoded.bytes, 'jpg');
  if (!hasTaskPhotoFile(deps.db, id, day, name) && countTaskPhotos(deps.db, id, day) >= MAX_TASK_PHOTOS) {
    return reply.code(409).send({ code: 'too_many_photos' });
  }
  const warn = (f: object, m: string) => req.log.warn(f, m);
  const file = putPhoto(deps.config.dataDir, decoded.bytes, 'jpg');
  const res = saveTaskUpload(deps, id, day, file, warn);
  return res.ok ? { photos: res.photos } : reply.code(res.status).send({ code: res.code });
};

const missingDeleteCode = (deps: ServerDeps, id: string, day: string): 'not_found' | 'not_on_day' | 'photo_not_found' => {
  const target = getTaskSeries(deps.db, id);
  if (!target) return 'not_found';
  const rec = getTaskDay(deps.db, id, day);
  if (!isTaskOnDay(target, day, rec, hasTaskPhoto(deps.db, id, day))) return 'not_on_day';
  return 'photo_not_found';
};

const deleteHandler = (deps: ServerDeps) => async (req: FastifyRequest<{ Params: DeleteParams }>, reply: FastifyReply) => {
  const { id, day, name } = req.params;
  if (!isDay(day)) return reply.code(400).send({ code: 'bad_request' });
  if (!validPhotoName(name)) return reply.code(404).send({ code: 'not_found' });
  const res = inTaskTx(deps.db, () => {
    const removed = removeTaskPhotoRow(deps.db, deps.figures, id, day, name);
    return removed.ok ? removed : { ok: false as const, code: missingDeleteCode(deps, id, day) };
  });
  if (!res.ok) return reply.code(404).send({ code: res.code });
  removePhotosSafe(deps.config.dataDir, res.orphans, (f, m) => req.log.warn(f, m));
  return { photos: res.photos };
};

export const taskPhotoRoutes = (app: FastifyInstance, deps: ServerDeps) => {
  app.post<{ Params: UploadParams }>('/api/tasks/:id/days/:day/photos', uploadHandler(deps));
  app.delete<{ Params: DeleteParams }>('/api/tasks/:id/days/:day/photos/:name', deleteHandler(deps));
};
