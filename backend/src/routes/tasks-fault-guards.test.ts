import { afterEach, describe, expect, it } from 'vitest';
import { openPhotoWorld, photoFiles, type World } from '../photos/test-helpers';
import { createTask, img1, seedAttempt, taskSnapshot, uploadAttemptPhoto, uploadTaskPhoto } from './task-photos-helpers';

let w: World | undefined;
afterEach(async () => { await w?.close(); w = undefined; });

const getDays = async (world: World, from: string, to: string) =>
  (await world.app.inject(`/api/tasks?from=${from}&to=${to}`)).json().days as { day: string; tasks: Record<string, unknown>[] }[];

describe('T161 direct fault-guard tests', () => {
  it('keeps an existing shared file when a duplicate-photo DB insert fails (fault f)', async () => {
    w = await openPhotoWorld();
    seedAttempt(w, 'a1', 'aaaaaaaaaaaaaaaa', 100);
    const name = await uploadAttemptPhoto(w, 'a1', img1);
    const t = await createTask(w.app, { startDay: '2026-12-01' });
    w.db.exec("CREATE TRIGGER fail_ins BEFORE INSERT ON task_photos BEGIN SELECT RAISE(ABORT, 'boom'); END");
    expect((await uploadTaskPhoto(w.app, t.id, '2026-12-01', img1)).statusCode).toBe(500);
    expect(photoFiles(w.dataDir)).toEqual([name]);
    expect((await w.app.inject(`/api/photos/${name}`)).statusCode).toBe(200);
  });

  it('splits onward when an earlier day has only a photo (fault h1)', async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { startDay: '2026-12-01' });
    const name = (await uploadTaskPhoto(w.app, t.id, '2026-12-01', img1)).json().photos[0].name as string;
    await w.app.inject({ method: 'PATCH', url: `/api/tasks/${t.id}`, payload: { day: '2026-12-01', scope: 'onward', startDay: '2026-12-10' } });
    const edit = await w.app.inject({ method: 'PATCH', url: `/api/tasks/${t.id}`, payload: { day: '2026-12-10', scope: 'onward', title: 'New' } });
    expect(edit.statusCode).toBe(200);
    expect(edit.json().id).not.toBe(t.id);
    expect((await getDays(w, '2026-12-01', '2026-12-01'))[0].tasks).toMatchObject([{ id: t.id, photos: [{ name }] }]);
  });

  it('copies a one-off instead of moving in place when another day has only a photo (fault h2)', async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { startDay: '2026-12-01' });
    const name = (await uploadTaskPhoto(w.app, t.id, '2026-12-05', img1)).json().photos[0].name as string;
    await w.app.inject({ method: 'PATCH', url: `/api/tasks/${t.id}`, payload: { day: '2026-12-01', scope: 'onward', repeat: 'none' } });
    const move = await w.app.inject({ method: 'PATCH', url: `/api/tasks/${t.id}`, payload: { day: '2026-12-01', scope: 'onward', startDay: '2026-12-08' } });
    expect(move.statusCode).toBe(200);
    expect(move.json().id).not.toBe(t.id);
    expect((await getDays(w, '2026-12-05', '2026-12-05'))[0].tasks).toMatchObject([{ id: t.id, photos: [{ name }] }]);
  });

  it('allows editing a photo-only day outside the shifted schedule (fault h3)', async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { startDay: '2026-12-01' });
    const name = (await uploadTaskPhoto(w.app, t.id, '2026-12-01', img1)).json().photos[0].name as string;
    await w.app.inject({ method: 'PATCH', url: `/api/tasks/${t.id}`, payload: { day: '2026-12-01', scope: 'onward', startDay: '2026-12-10' } });
    const edit = await w.app.inject({ method: 'PATCH', url: `/api/tasks/${t.id}`, payload: { day: '2026-12-01', scope: 'day', title: 'Kept' } });
    expect(edit.statusCode).toBe(200);
    expect((await getDays(w, '2026-12-01', '2026-12-01'))[0].tasks).toMatchObject([{ id: edit.json().id, title: 'Kept', photos: [{ name }] }]);
  });

  it('keeps a skipped destination line with only a photo on the old series when turning daily into a one-off (fault h4)', async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { startDay: '2026-12-01' });
    const name = (await uploadTaskPhoto(w.app, t.id, '2026-12-05', img1)).json().photos[0].name as string;
    w.db.prepare('INSERT INTO task_days(series_id, day, skipped) VALUES(?,?,1)').run(t.id, '2026-12-05');
    const res = await w.app.inject({ method: 'PATCH', url: `/api/tasks/${t.id}`, payload: { day: '2026-12-01', scope: 'onward', repeat: 'none', startDay: '2026-12-05' } });
    expect(res.statusCode).toBe(200);
    expect(res.json().id).not.toBe(t.id);
    expect(w.db.prepare('SELECT skipped FROM task_days WHERE series_id=? AND day=?').get(t.id, '2026-12-05')).toEqual({ skipped: 1 });
    expect(photoFiles(w.dataDir)).toEqual([name]);
  });

  it('copies a one-off when editing its startDay while another day has a record (fault j)', async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { startDay: '2026-12-01' });
    await w.app.inject({ method: 'PUT', url: `/api/tasks/${t.id}/days/2026-12-05`, payload: { done: true, note: 'keep' } });
    await w.app.inject({ method: 'PATCH', url: `/api/tasks/${t.id}`, payload: { day: '2026-12-01', scope: 'onward', repeat: 'none' } });
    const move = await w.app.inject({ method: 'PATCH', url: `/api/tasks/${t.id}`, payload: { day: '2026-12-01', scope: 'onward', startDay: '2026-12-08' } });
    expect(move.statusCode).toBe(200);
    expect(move.json().id).not.toBe(t.id);
    expect((await getDays(w, '2026-12-05', '2026-12-05'))[0].tasks).toMatchObject([{ id: t.id, done: true, note: 'keep' }]);
  });

  it('preserves done on a partial save that omits done (fault k)', async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { repeat: 'none', startDay: '2026-12-01' });
    await w.app.inject({ method: 'PUT', url: `/api/tasks/${t.id}/days/2026-12-01`, payload: { done: true } });
    const res = await w.app.inject({ method: 'PUT', url: `/api/tasks/${t.id}/days/2026-12-01`, payload: { note: 'later' } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ done: true, note: 'later' });
  });

  it('allows saving a record on a photo-only day outside the shifted schedule (fault l)', async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { startDay: '2026-12-01' });
    await uploadTaskPhoto(w.app, t.id, '2026-12-03', img1);
    await w.app.inject({ method: 'PATCH', url: `/api/tasks/${t.id}`, payload: { day: '2026-12-01', scope: 'onward', startDay: '2026-12-10' } });
    const res = await w.app.inject({ method: 'PUT', url: `/api/tasks/${t.id}/days/2026-12-03`, payload: { done: true } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ done: true });
  });

  it('refuses deleting on a day the task is not on without changing state (fault m)', async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { repeat: 'none', startDay: '2026-12-01' });
    const before = taskSnapshot(w);
    const res = await w.app.inject({ method: 'POST', url: `/api/tasks/${t.id}/delete`, payload: { day: '2026-12-02', scope: 'day' } });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ code: 'not_on_day' });
    expect(taskSnapshot(w)).toEqual(before);
  });

  it('refuses unknown fields on PUT and PATCH without changing state (fault n)', async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { repeat: 'none', startDay: '2026-12-01' });
    const before = taskSnapshot(w);
    const put = await w.app.inject({ method: 'PUT', url: `/api/tasks/${t.id}/days/2026-12-01`, payload: { done: true, extra: 1 } });
    expect(put.statusCode).toBe(400);
    expect(put.json()).toEqual({ code: 'bad_request' });
    const patch = await w.app.inject({ method: 'PATCH', url: `/api/tasks/${t.id}`, payload: { day: '2026-12-01', scope: 'day', title: 'X', extra: 1 } });
    expect(patch.statusCode).toBe(400);
    expect(patch.json()).toEqual({ code: 'bad_request' });
    expect(taskSnapshot(w)).toEqual(before);
  });
});
