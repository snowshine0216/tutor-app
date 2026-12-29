import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openPhotoWorld, paddedJpeg, photoFiles, type World } from '../photos/test-helpers';
import { migrate } from '../store/db';
import { createTask, deleteTaskPhoto, img, img1, taskSnapshot, uploadTaskPhoto } from './task-photos-helpers';

let w: World | undefined;
afterEach(async () => { await w?.close(); w = undefined; });

const expectRefusals = async (world: World, taskId: string) => {
  const tooLarge = paddedJpeg(4 * 1024 * 1024 + 100).toString('base64');
  const checks: [number, string, ReturnType<typeof uploadTaskPhoto>][] = [
    [400, 'bad_image', uploadTaskPhoto(world.app, taskId, '2026-12-01', 'not-base64!!!')],
    [413, 'photo_too_large', uploadTaskPhoto(world.app, taskId, '2026-12-01', tooLarge)],
    [404, 'not_found', uploadTaskPhoto(world.app, 'missing', '2026-12-01', img(96, 16))],
    [409, 'not_on_day', uploadTaskPhoto(world.app, taskId, '2026-12-02', img(96, 16))],
    [400, 'bad_request', uploadTaskPhoto(world.app, taskId, '2026-02-30', img(96, 16))],
  ];
  for (const [status, code, call] of checks) {
    const res = await call;
    expect(res.statusCode).toBe(status);
    expect(res.json()).toEqual({ code });
  }
};

const verifyCopySplitMove = async (world: World) => {
  const rep = await createTask(world.app, { title: 'Daily', startDay: '2026-12-01' });
  const p1 = (await uploadTaskPhoto(world.app, rep.id, '2026-12-02', img(16))).json().photos[0].name as string;
  const p2 = (await uploadTaskPhoto(world.app, rep.id, '2026-12-02', img(24))).json().photos[1].name as string;
  const p5 = (await uploadTaskPhoto(world.app, rep.id, '2026-12-05', img(32))).json().photos[0].name as string;
  const copyId = (await world.app.inject({ method: 'PATCH', url: `/api/tasks/${rep.id}`, payload: { day: '2026-12-02', scope: 'day', title: 'Copy' } })).json().id;
  expect((await world.app.inject('/api/tasks?from=2026-12-02&to=2026-12-02')).json().days[0].tasks)
    .toMatchObject([{ id: copyId, title: 'Copy', photos: [{ name: p1 }, { name: p2 }] }]);
  const splitId = (await world.app.inject({ method: 'PATCH', url: `/api/tasks/${rep.id}`, payload: { day: '2026-12-04', scope: 'onward', title: 'Split' } })).json().id;
  expect((await world.app.inject('/api/tasks?from=2026-12-05&to=2026-12-05')).json().days[0].tasks)
    .toMatchObject([{ id: splitId, title: 'Split', photos: [{ name: p5 }] }]);
  return { copyId, splitId, p1, p2, p5 };
};

describe('task photo transitions, limits, safety and rollback', () => {
  it('moves photos oldest-first on copy, split, move and drops them on day/onward delete', async () => {
    w = await openPhotoWorld();
    const { copyId, splitId, p1, p2, p5 } = await verifyCopySplitMove(w);
    expect((await w.app.inject({ method: 'PATCH', url: `/api/tasks/${copyId}`, payload: { day: '2026-12-02', scope: 'onward', startDay: '2026-12-08' } })).json()).toEqual({ id: copyId });
    const put = await w.app.inject({ method: 'PUT', url: `/api/tasks/${copyId}/days/2026-12-08`, payload: { done: true } });
    expect(put.json().photos.map((p: { name: string }) => p.name)).toEqual([p1, p2]);
    expect((await w.app.inject({ method: 'POST', url: `/api/tasks/${copyId}/delete`, payload: { day: '2026-12-08', scope: 'day' } })).statusCode).toBe(200);
    expect(photoFiles(w.dataDir)).toEqual([p5]);
    expect((await w.app.inject({ method: 'POST', url: `/api/tasks/${splitId}/delete`, payload: { day: '2026-12-04', scope: 'onward' } })).statusCode).toBe(200);
    expect(photoFiles(w.dataDir)).toEqual([]);
  });

  it('keeps a photo-only day visible when startDay shifts past it', async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { startDay: '2026-12-01' });
    const name = (await uploadTaskPhoto(w.app, t.id, '2026-12-03', img1)).json().photos[0].name as string;
    await w.app.inject({ method: 'PATCH', url: `/api/tasks/${t.id}`, payload: { day: '2026-12-01', scope: 'onward', startDay: '2026-12-10' } });
    expect((await w.app.inject('/api/tasks?from=2026-12-03&to=2026-12-03')).json().days[0].tasks)
      .toMatchObject([{ id: t.id, photos: [{ name }] }]);
  });

  it('enforces limit 6, dedupes duplicates, and rejects bad inputs without writing DB or disk', async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { repeat: 'none', startDay: '2026-12-01' });
    for (let i = 0; i < 6; i++) expect((await uploadTaskPhoto(w.app, t.id, '2026-12-01', img(16 + i * 8, 16))).statusCode).toBe(200);
    const before = taskSnapshot(w);
    const dup = await uploadTaskPhoto(w.app, t.id, '2026-12-01', img(16, 16));
    expect(dup.statusCode).toBe(200);
    expect(dup.json().photos).toHaveLength(6);
    expect((await uploadTaskPhoto(w.app, t.id, '2026-12-01', img(80, 16))).statusCode).toBe(409);
    await expectRefusals(w, t.id);
    expect(taskSnapshot(w)).toEqual(before);
    expect((await deleteTaskPhoto(w.app, t.id, '2026-12-01', `${'0'.repeat(64)}.jpg`)).statusCode).toBe(404);
  });

  it('removes uploaded file on failed DB write and stays 200 without leaks when post-COMMIT unlink fails', async () => {
    w = await openPhotoWorld();
    const logs: string[] = [];
    w.app.log.warn = ((a: unknown, b?: unknown) => logs.push(JSON.stringify([a, b]))) as typeof w.app.log.warn;
    const t = await createTask(w.app, { title: '秘密标题XYZ', startDay: '2026-12-01' });
    w.db.exec("CREATE TRIGGER fail_task_photo BEFORE INSERT ON task_photos BEGIN SELECT RAISE(ABORT, 'boom'); END");
    expect((await uploadTaskPhoto(w.app, t.id, '2026-12-01', img1)).statusCode).toBe(500);
    expect(photoFiles(w.dataDir)).toEqual([]);
    w.db.exec('DROP TRIGGER fail_task_photo');
    const name = (await uploadTaskPhoto(w.app, t.id, '2026-12-01', img1)).json().photos[0].name as string;
    rmSync(join(w.dataDir, 'photos', name), { force: true });
    mkdirSync(join(w.dataDir, 'photos', name, 'sub'), { recursive: true });
    expect((await deleteTaskPhoto(w.app, t.id, '2026-12-01', name)).json()).toEqual({ photos: [] });
    expect(readdirSync(join(w.dataDir, 'photos'))).toContain(name);
    expect(logs.join(' ')).toContain('remove photo failed');
    expect(logs.join(' ')).not.toContain('秘密标题XYZ');
  });

  it('returns distinct 404 codes for a missing task, off-day task, and already-deleted photo', { meta: { guards: ['R391.14'] } }, async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { repeat: 'none', startDay: '2026-12-01' });
    const missingName = `${'0'.repeat(64)}.jpg`;
    const noTask = await deleteTaskPhoto(w.app, 'missing', '2026-12-01', missingName);
    const offDay = await deleteTaskPhoto(w.app, t.id, '2026-12-02', missingName);
    const noPhoto = await deleteTaskPhoto(w.app, t.id, '2026-12-01', missingName);
    expect([noTask.statusCode, noTask.json()]).toEqual([404, { code: 'not_found' }]);
    expect([offDay.statusCode, offDay.json()]).toEqual([404, { code: 'not_on_day' }]);
    expect([noPhoto.statusCode, noPhoto.json()]).toEqual([404, { code: 'photo_not_found' }]);
  });

  it('keeps task_photos rows across schema_version rollback to 15 and re-migration', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-t161-photo-'));
    try {
      w = await openPhotoWorld([], dir);
      const t = await createTask(w.app, { startDay: '2026-12-01' });
      const name = (await uploadTaskPhoto(w.app, t.id, '2026-12-01', img1)).json().photos[0].name as string;
      await w.close();
      w = await openPhotoWorld([], dir);
      w.db.exec('UPDATE schema_version SET version = 15');
      migrate(w.db);
      expect((await w.app.inject('/api/tasks?from=2026-12-01&to=2026-12-01')).json().days[0].tasks[0].photos)
        .toEqual([{ name, url: `/api/photos/${name}` }]);
      expect(existsSync(join(dir, 'photos', name))).toBe(true);
    } finally { rmSync(dir, { recursive: true, force: true }); w = undefined; }
  });
});
