import { afterEach, describe, expect, it } from 'vitest';
import { openPhotoWorld, photoFiles, type World } from '../photos/test-helpers';
import { createTask, img1, taskSnapshot, uploadTaskPhoto } from './task-photos-helpers';

let w: World | undefined;
afterEach(async () => { await w?.close(); w = undefined; });

const getRange = async (world: World, from: string, to: string) =>
  (await world.app.inject(`/api/tasks?from=${from}&to=${to}`)).json().days as { day: string; tasks: Record<string, unknown>[] }[];

const patchTask = (world: World, id: string, payload: Record<string, unknown>) =>
  world.app.inject({ method: 'PATCH', url: `/api/tasks/${id}`, payload });

const putDay = (world: World, id: string, day: string, payload: Record<string, unknown>) =>
  world.app.inject({ method: 'PUT', url: `/api/tasks/${id}/days/${day}`, payload });

const delTask = (world: World, id: string, day: string, scope: 'day' | 'onward') =>
  world.app.inject({ method: 'POST', url: `/api/tasks/${id}/delete`, payload: { day, scope } });

describe('T161 review findings 1, 2, 3 and 6', () => {
  it('keeps an ended task ended after a title-only onward edit on a recorded day past endDay', { meta: { guards: ['R381.1'] } }, async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { title: 'T1', startDay: '2026-12-01' });
    await putDay(w, t.id, '2026-12-15', { done: true });
    expect((await patchTask(w, t.id, { day: '2026-12-01', scope: 'onward', endDay: '2026-12-10' })).statusCode).toBe(200);
    const edit = await patchTask(w, t.id, { day: '2026-12-15', scope: 'onward', title: 'T2' });
    expect(edit.statusCode).toBe(200);
    const days = await getRange(w, '2026-12-10', '2026-12-17');
    expect(days.find((d) => d.day === '2026-12-15')?.tasks).toMatchObject([{ id: edit.json().id, title: 'T2', done: true }]);
    expect(days.find((d) => d.day === '2026-12-16')?.tasks).toEqual([]);
    expect(days.find((d) => d.day === '2026-12-17')?.tasks).toEqual([]);
    const bad = await patchTask(w, edit.json().id, { day: '2026-12-15', scope: 'onward', repeat: 'weekdays' });
    expect(bad.statusCode).toBe(400);
  });

  it('shows a one-off turned from daily on startDay when that day had an empty skipped line', { meta: { guards: ['R381.2'] } }, async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { title: 'Daily', startDay: '2026-12-01' });
    expect((await delTask(w, t.id, '2026-12-05', 'day')).statusCode).toBe(200);
    const res = await patchTask(w, t.id, { day: '2026-12-01', scope: 'onward', repeat: 'none', startDay: '2026-12-05' });
    expect(res.statusCode).toBe(200);
    const days = await getRange(w, '2026-12-01', '2026-12-06');
    expect(days.find((d) => d.day === '2026-12-05')?.tasks).toMatchObject([{ id: res.json().id, title: 'Daily', repeat: 'none' }]);
    expect(days.filter((d) => d.day !== '2026-12-05').every((d) => d.tasks.length === 0)).toBe(true);
  });

  it('leaves a skipped record with the old series when turning daily into a one-off on that day', { meta: { guards: ['R381.6'] } }, async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { title: 'Daily', startDay: '2026-12-01' });
    await putDay(w, t.id, '2026-12-05', { done: true, note: 'old-deleted' });
    expect((await delTask(w, t.id, '2026-12-05', 'day')).statusCode).toBe(200);
    const res = await patchTask(w, t.id, { day: '2026-12-01', scope: 'onward', repeat: 'none', startDay: '2026-12-05' });
    expect(res.statusCode).toBe(200);
    expect(res.json().id).not.toBe(t.id);
    const oldRow = w.db.prepare('SELECT note, skipped FROM task_days WHERE series_id = ? AND day = ?').get(t.id, '2026-12-05');
    expect(oldRow).toEqual({ note: 'old-deleted', skipped: 1 });
    const days = await getRange(w, '2026-12-05', '2026-12-05');
    expect(days[0].tasks).toMatchObject([{ id: res.json().id, done: false, note: '' }]);
  });

  it('handles skipped line on target startDay when splitting daily with an earlier record into a one-off', { meta: { guards: ['R381.7'] } }, async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { title: 'Daily', startDay: '2026-12-01' });
    await putDay(w, t.id, '2026-12-01', { done: true, note: 'root' });
    await putDay(w, t.id, '2026-12-02', { done: true, note: 'early' });
    await putDay(w, t.id, '2026-12-05', { done: true, note: 'kept-skip' });
    await delTask(w, t.id, '2026-12-05', 'day');
    expect((await patchTask(w, t.id, { day: '2026-12-01', scope: 'onward', startDay: '2026-12-05' })).statusCode).toBe(200);
    const res = await patchTask(w, t.id, { day: '2026-12-02', scope: 'onward', repeat: 'none' });
    expect(res.statusCode).toBe(200);
    expect(w.db.prepare('SELECT note, skipped FROM task_days WHERE series_id = ? AND day = ?').get(t.id, '2026-12-05'))
      .toEqual({ note: 'kept-skip', skipped: 1 });
    const days = await getRange(w, '2026-12-01', '2026-12-05');
    expect(days.find((d) => d.day === '2026-12-01')?.tasks).toMatchObject([{ id: t.id, done: true, note: 'root' }]);
    expect(days.find((d) => d.day === '2026-12-05')?.tasks).toMatchObject([{ id: res.json().id, done: false, note: '' }]);
    expect(days.find((d) => d.day === '2026-12-02')?.tasks).toMatchObject([{ id: res.json().id, done: true, note: 'early' }]);
  });

  it('handles skipped line with empty newline when splitting daily with earlier record into a one-off', { meta: { guards: ['R381.8'] } }, async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { title: 'Daily', startDay: '2026-12-01' });
    await putDay(w, t.id, '2026-12-01', { done: true, note: 'root' });
    await putDay(w, t.id, '2026-12-02', { done: true, note: 'early' });
    await putDay(w, t.id, '2026-12-05', { note: '\n' });
    await delTask(w, t.id, '2026-12-05', 'day');
    expect((await patchTask(w, t.id, { day: '2026-12-01', scope: 'onward', startDay: '2026-12-05' })).statusCode).toBe(200);
    const res = await patchTask(w, t.id, { day: '2026-12-02', scope: 'onward', repeat: 'none' });
    expect(res.statusCode).toBe(200);
    const days = await getRange(w, '2026-12-05', '2026-12-05');
    expect(days[0].tasks).toMatchObject([{ id: res.json().id, done: false, note: '' }]);
  });

  it('moves a one-off and its photo onto a skipped line whose note is only newline or full-width space', { meta: { guards: ['R381.3'] } }, async () => {
    for (const blank of ['\n', '\u3000', ' \t\n ']) {
      const world = await openPhotoWorld();
      try {
        const t = await createTask(world.app, { repeat: 'none', startDay: '2026-12-02' });
        const name = (await uploadTaskPhoto(world.app, t.id, '2026-12-02', img1)).json().photos[0].name as string;
        world.db.prepare('INSERT INTO task_days(series_id, day, note, skipped) VALUES(?,?,?,1)').run(t.id, '2026-12-05', blank);
        const res = await patchTask(world, t.id, { day: '2026-12-02', scope: 'onward', startDay: '2026-12-05' });
        expect(res.statusCode).toBe(200);
        const days = await getRange(world, '2026-12-02', '2026-12-05');
        expect(days[0].tasks).toEqual([]);
        expect(days[3].tasks).toMatchObject([{ id: res.json().id, photos: [{ name }] }]);
        expect(photoFiles(world.dataDir)).toEqual([name]);
      } finally { await world.close(); }
    }
  });

  it('refuses a PATCH with only day and scope without creating a copy', async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { title: 'Only', startDay: '2026-12-01' });
    const before = taskSnapshot(w);
    const res = await patchTask(w, t.id, { day: '2026-12-01', scope: 'day' });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ code: 'bad_request' });
    expect(taskSnapshot(w)).toEqual(before);
    const res2 = await patchTask(w, t.id, { day: '2026-12-01', scope: 'onward' });
    expect(res2.statusCode).toBe(400);
    expect(res2.json()).toEqual({ code: 'bad_request' });
    expect(taskSnapshot(w)).toEqual(before);
  });

  it('keeps a shortened dead task from regaining days on a title-only onward rename before startDay', { meta: { guards: ['R382.1'] } }, async () => {
    w = await openPhotoWorld();
    const t = await createTask(w.app, { title: 'A', startDay: '2026-12-01' });
    for (const d of ['2026-12-02', '2026-12-03', '2026-12-06']) await putDay(w, t.id, d, { done: true });
    expect((await patchTask(w, t.id, { day: '2026-12-01', scope: 'onward', startDay: '2026-12-10' })).statusCode).toBe(200);
    expect((await patchTask(w, t.id, { day: '2026-12-06', scope: 'onward', title: 'B' })).statusCode).toBe(200);
    const rename = await patchTask(w, t.id, { day: '2026-12-03', scope: 'onward', title: 'C' });
    expect(rename.statusCode).toBe(200);
    const days = await getRange(w, '2026-12-01', '2026-12-10');
    expect(days.find((d) => d.day === '2026-12-02')?.tasks).toMatchObject([{ id: t.id, title: 'A', done: true }]);
    expect(days.find((d) => d.day === '2026-12-03')?.tasks).toMatchObject([{ id: rename.json().id, title: 'C', done: true }]);
    expect(days.find((d) => d.day === '2026-12-04')?.tasks).toEqual([]);
    expect(days.find((d) => d.day === '2026-12-05')?.tasks).toEqual([]);
    const c = w.db.prepare('SELECT start_day, end_day FROM task_series WHERE id = ?').get(rename.json().id);
    expect(c).toEqual({ start_day: '2026-12-10', end_day: '2026-12-05' });
  });
});
