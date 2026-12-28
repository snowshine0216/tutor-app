import type { FastifyInstance } from 'fastify';
import { b64, jpeg } from '../figures/test-images';
import { saveAttempts, toAttempt } from '../memory/attempts';
import { attemptOf, photoFiles, type World } from '../photos/test-helpers';

export const img = (width: number, height = 16) => b64(jpeg(width, height));
export const img1 = img(16, 16);
export const img2 = img(24, 16);

export const createTask = async (app: FastifyInstance, over: Record<string, unknown> = {}) =>
  (await app.inject({
    method: 'POST', url: '/api/tasks',
    payload: { title: '口算练习', subject: 'math', detail: '', repeat: 'daily', weekdays: [], startDay: '2026-12-01', ...over },
  })).json();

export const uploadTaskPhoto = (app: FastifyInstance, id: string, day: string, image = img1) =>
  app.inject({ method: 'POST', url: `/api/tasks/${id}/days/${day}/photos`, payload: { image, mime: 'image/jpeg' } });

export const deleteTaskPhoto = (app: FastifyInstance, id: string, day: string, name: string) =>
  app.inject({ method: 'DELETE', url: `/api/tasks/${id}/days/${day}/photos/${name}` });

export const seedAttempt = (world: World, id: string, wsId: string, ts: number, question = 'q1') =>
  saveAttempts(world.db, [toAttempt(attemptOf({ worksheetId: wsId, question }), new Date(ts), id)]);

export const uploadAttemptPhoto = async (world: World, id: string, image = img1) => {
  const res = await world.app.inject({ method: 'PUT', url: `/api/attempts/${id}/photo`, payload: { image, mime: 'image/jpeg' } });
  return String(res.json().photo.url).split('/').pop()!;
};

export const taskSnapshot = (world: World) => ({
  series: world.db.prepare('SELECT * FROM task_series ORDER BY sort, id').all(),
  days: world.db.prepare('SELECT * FROM task_days ORDER BY series_id, day').all(),
  photos: world.db.prepare('SELECT * FROM task_photos ORDER BY series_id, day, file').all(),
  files: photoFiles(world.dataDir),
});
