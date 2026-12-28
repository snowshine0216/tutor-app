import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openPhotoWorld, photoFiles, type World } from '../photos/test-helpers';
import {
  createTask, deleteTaskPhoto, img, img1, img2, seedAttempt, uploadAttemptPhoto, uploadTaskPhoto,
} from './task-photos-helpers';

let w: World | undefined;
afterEach(async () => { await w?.close(); w = undefined; });

const setupShared = async () => {
  const world = await openPhotoWorld();
  seedAttempt(world, 'a1', 'aaaaaaaaaaaaaaaa', 100);
  const name = await uploadAttemptPhoto(world, 'a1', img1);
  const t = await createTask(world.app);
  const upT = await uploadTaskPhoto(world.app, t.id, '2026-12-01', img1);
  return { world, name, taskId: t.id as string, upT };
};

describe('shared photo lifetime between questions and tasks', () => {
  it('keeps file when deleting question first, then deletes when removing task photo', async () => {
    const s = await setupShared();
    w = s.world;
    expect(s.upT.statusCode).toBe(200);
    expect(s.upT.json()).toEqual({ photos: [{ name: s.name, url: `/api/photos/${s.name}` }] });
    expect((await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: ['a1'] } })).statusCode).toBe(200);
    expect((await w.app.inject(`/api/photos/${s.name}`)).statusCode).toBe(200);
    expect(photoFiles(w.dataDir)).toEqual([s.name]);
    const delT = await deleteTaskPhoto(w.app, s.taskId, '2026-12-01', s.name);
    expect(delT.json()).toEqual({ photos: [] });
    expect((await w.app.inject(`/api/photos/${s.name}`)).statusCode).toBe(404);
    expect(photoFiles(w.dataDir)).toEqual([]);
  });

  it('keeps file when removing task photo first, then deletes when deleting question', async () => {
    const s = await setupShared();
    w = s.world;
    expect((await deleteTaskPhoto(w.app, s.taskId, '2026-12-01', s.name)).statusCode).toBe(200);
    expect((await w.app.inject(`/api/photos/${s.name}`)).statusCode).toBe(200);
    expect(photoFiles(w.dataDir)).toEqual([s.name]);
    expect((await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: ['a1'] } })).statusCode).toBe(200);
    expect((await w.app.inject(`/api/photos/${s.name}`)).statusCode).toBe(404);
    expect(photoFiles(w.dataDir)).toEqual([]);
  });

  it('keeps shared task photo across question replace (换一张) and remove (移除图片)', async () => {
    const s = await setupShared();
    w = s.world;
    const name2 = await uploadAttemptPhoto(w, 'a1', img2);
    expect((await w.app.inject(`/api/photos/${s.name}`)).statusCode).toBe(200);
    expect(photoFiles(w.dataDir)).toEqual(expect.arrayContaining([s.name, name2]));
    expect((await w.app.inject({ method: 'DELETE', url: '/api/attempts/a1/photo' })).statusCode).toBe(200);
    expect(photoFiles(w.dataDir)).toEqual([s.name]);
    await uploadAttemptPhoto(w, 'a1', img1);
    expect((await w.app.inject({ method: 'DELETE', url: '/api/attempts/a1/photo' })).statusCode).toBe(200);
    expect((await w.app.inject(`/api/photos/${s.name}`)).statusCode).toBe(200);
    expect(photoFiles(w.dataDir)).toEqual([s.name]);
  });

  it('keeps a hidden older check line and its file when deleting a task photo', { meta: { guards: ['R381.5'] } }, async () => {
    w = await openPhotoWorld();
    seedAttempt(w, 'old', 'aaaaaaaaaaaaaaaa', 100, 'q1');
    const name = await uploadAttemptPhoto(w, 'old', img1);
    const t = await createTask(w.app);
    await uploadTaskPhoto(w.app, t.id, '2026-12-01', img1);
    seedAttempt(w, 'new', 'aaaaaaaaaaaaaaaa', 200, 'q2');
    expect((await w.app.inject(`/api/photos/${name}`)).statusCode).toBe(200);
    expect((await deleteTaskPhoto(w.app, t.id, '2026-12-01', name)).statusCode).toBe(200);
    expect(w.db.prepare("SELECT file, origin FROM attempt_photos WHERE attempt_id = 'old'").get()).toEqual({ file: name, origin: 'parent' });
    expect((await w.app.inject(`/api/photos/${name}`)).statusCode).toBe(200);
    expect(photoFiles(w.dataDir)).toEqual([name]);
  });

  it('re-writes a missing file when re-uploading an existing task photo even at the limit of 6', { meta: { guards: ['R381.4'] } }, async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { repeat: 'none', startDay: '2026-12-01' });
    for (let i = 0; i < 6; i++) expect((await uploadTaskPhoto(w.app, t.id, '2026-12-01', img(16 + i * 8, 16))).statusCode).toBe(200);
    const name = (await w.app.inject('/api/tasks?from=2026-12-01&to=2026-12-01')).json().days[0].tasks[0].photos[0].name as string;
    rmSync(join(w.dataDir, 'photos', name), { force: true });
    expect((await w.app.inject(`/api/photos/${name}`)).statusCode).toBe(404);
    expect((await uploadTaskPhoto(w.app, t.id, '2026-12-01', img(16, 16))).statusCode).toBe(200);
    expect((await w.app.inject(`/api/photos/${name}`)).statusCode).toBe(200);
    expect((await uploadTaskPhoto(w.app, t.id, '2026-12-01', img(96, 16))).statusCode).toBe(409);
    expect(photoFiles(w.dataDir)).toHaveLength(6);
  });

  it('shares the same file across two tasks and across two days of one task', async () => {
    w = await openPhotoWorld();
    const t1 = await createTask(w.app, { title: 'T1' });
    const t2 = await createTask(w.app, { title: 'T2' });
    const name = (await uploadTaskPhoto(w.app, t1.id, '2026-12-01', img1)).json().photos[0].name as string;
    await uploadTaskPhoto(w.app, t1.id, '2026-12-02', img1);
    await uploadTaskPhoto(w.app, t2.id, '2026-12-01', img1);
    await deleteTaskPhoto(w.app, t1.id, '2026-12-01', name);
    expect(photoFiles(w.dataDir)).toEqual([name]);
    expect((await w.app.inject(`/api/photos/${name}`)).statusCode).toBe(200);
    await deleteTaskPhoto(w.app, t1.id, '2026-12-02', name);
    expect(photoFiles(w.dataDir)).toEqual([name]);
    await deleteTaskPhoto(w.app, t2.id, '2026-12-01', name);
    expect(photoFiles(w.dataDir)).toEqual([]);
    expect((await w.app.inject(`/api/photos/${name}`)).statusCode).toBe(404);
  });
});
