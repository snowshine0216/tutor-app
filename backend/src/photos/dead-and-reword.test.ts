import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { b64, jpeg } from '../figures/test-images';
import { saveAttempts, toAttempt } from '../memory/attempts';
import { linkPhotos } from './link';
import { attemptOf, gradeReply, hashOf, openPhotoWorld, readReply, writeTrace, type World } from './test-helpers';

let w: World | undefined;
afterEach(async () => { await w?.close(); w = undefined; });

const img1 = b64(jpeg(16, 16));
const img2 = b64(jpeg(24, 24));
const img3 = b64(jpeg(32, 32));
const hash1 = hashOf(img1);
const ws1 = hash1.slice(0, 16);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const seed = (world: World, id: string, wsId: string | undefined, ts: number, question: string) =>
  saveAttempts(world.db, [toAttempt(attemptOf({ worksheetId: wsId, question }), new Date(ts), id)]);
const lineOf = (world: World, id: string) =>
  world.db.prepare('SELECT file, origin FROM attempt_photos WHERE attempt_id = ?').get(id) as { file: string; origin: string } | undefined;
const rowsOf = async (world: World) =>
  ((await world.app.inject('/api/attempts?size=100')).json().rows as { id: string; question: string; photo?: { url: string } }[]);

const saveCheck = async (world: World, wsId: string, question: string) => {
  await sleep(5);
  await world.app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [attemptOf({ worksheetId: wsId, question })] } });
  return (await rowsOf(world))[0];
};

const runDeadPictureFlow = async (world: World, restartBeforeFinal: boolean) => {
  await world.app.inject({ method: 'POST', url: '/api/grade', payload: { image: img1, mime: 'image/jpeg' } });
  const r1 = await saveCheck(world, ws1, 'qA');
  const up = await world.app.inject({ method: 'PUT', url: `/api/attempts/${r1.id}/photo`, payload: { image: img2, mime: 'image/jpeg' } });
  const parentFile = String(up.json().photo.url).split('/').pop()!;
  const r2 = await saveCheck(world, ws1, 'qA');
  expect(r2.photo?.url).toBe(`/api/photos/${parentFile}`);
  await world.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: [r2.id] } });
  expect(existsSync(join(world.dataDir, 'photos', parentFile))).toBe(false);
  expect(lineOf(world, r1.id)).toBeUndefined();
  const nextWorld = restartBeforeFinal ? await restart(world) : world;
  const r3 = await saveCheck(nextWorld, ws1, 'qA');
  expect(r3.photo?.url).toBe(`/api/photos/${hash1}.jpg`);
  expect((await nextWorld.app.inject(r3.photo!.url)).statusCode).toBe(200);
  return nextWorld;
};

const restart = async (world: World): Promise<World> => {
  const dir = world.dataDir;
  await world.close();
  return openPhotoWorld([gradeReply()], dir);
};

describe('dead picture after re-check (item 1)', () => {
  it('DELETE: check, 换一张, recheck, delete new row, recheck again shows the sheet page', { meta: { guards: ['R320.70'] } }, async () => {
    w = await openPhotoWorld([gradeReply()]);
    w = await runDeadPictureFlow(w, false);
  });

  it('DELETE: dead picture scenario with restart before final recheck shows the sheet page', { meta: { guards: ['R320.71'] } }, async () => {
    w = await openPhotoWorld([gradeReply()]);
    w = await runDeadPictureFlow(w, true);
  });

const setupHiddenReadRow = async (world: World) => {
  const { id: lessonId } = (await world.app.inject({ method: 'POST', url: '/api/read', payload: { image: img1, mime: 'image/jpeg' } })).json();
  await world.app.inject({ method: 'POST', url: '/api/read/review', payload: { id: lessonId, n: 1 } });
  const [readRow] = await rowsOf(world);
  expect(readRow.photo?.url).toBe(`/api/photos/${hash1}.jpg`);
  seed(world, 'none-row', ws1, Date.now() - 500, 'removed-q');
  world.db.prepare("INSERT INTO attempt_photos (attempt_id, file, origin) VALUES ('none-row', '', 'none')").run();
  const newerTs = Date.now() + 50;
  saveAttempts(world.db, [toAttempt(attemptOf({ subject: 'english', question: 'Which apple?', worksheetId: ws1 }), new Date(newerTs), 'hider')]);
  saveAttempts(world.db, [toAttempt(attemptOf({ subject: 'english', question: 'Other q', worksheetId: ws1 }), new Date(newerTs), 'sharer')]);
  linkPhotos(world.db, world.dataDir);
  await world.app.inject({ method: 'PUT', url: '/api/attempts/hider/photo', payload: { image: img3, mime: 'image/jpeg' } });
  return readRow;
};

  it('LINK: hidden 拍照读题 row whose file was deleted becomes visible again and shows the sheet page; none lines stay', { meta: { guards: ['R320.72'] } }, async () => {
    w = await openPhotoWorld([readReply('Which apple?')]);
    const readRow = await setupHiddenReadRow(w);
    // Deleting sharer removes hash1.jpg because readRow is hidden behind hider.
    await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: ['sharer'] } });
    expect(existsSync(join(w.dataDir, 'photos', `${hash1}.jpg`))).toBe(false);
    expect(lineOf(w, readRow.id)).toBeUndefined();
    expect(lineOf(w, 'none-row')).toEqual({ file: '', origin: 'none' });
    // The parent deletes hider too: its own picture no longer counts for the question (P4).
    await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: ['hider'] } });
    // A newer check of ws1 without 'Which apple?' hides hider, so readRow becomes visible again; tryLinkPhotos restores it.
    await sleep(60);
    await w.app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [attemptOf({ subject: 'english', question: 'Third q', worksheetId: ws1 })] } });
    const restored = (await rowsOf(w)).find((r) => r.id === readRow.id);
    expect(restored?.photo?.url).toBe(`/api/photos/${hash1}.jpg`);
    expect((await w.app.inject(restored!.photo!.url)).statusCode).toBe(200);
  });

  it('LINK: carry-over skips a missing parent file on disk and falls through to the sheet page', { meta: { guards: ['R320.94'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seed(w, 'old', ws1, 100, 'qA');
    linkPhotos(w.db, w.dataDir);
    const up = await w.app.inject({ method: 'PUT', url: '/api/attempts/old/photo', payload: { image: img2, mime: 'image/jpeg' } });
    const parentFile = String(up.json().photo.url).split('/').pop()!;
    rmSync(join(w.dataDir, 'photos', parentFile));
    seed(w, 'new', ws1, 200, 'qA');
    linkPhotos(w.db, w.dataDir);
    expect(lineOf(w, 'new')).toEqual({ file: `${hash1}.jpg`, origin: 'sheet' });
    expect((await w.app.inject(`/api/photos/${hash1}.jpg`)).statusCode).toBe(200);
  });
});

describe('photo endpoints on unpatchable rows (item 2 server)', () => {
  it('UPLOAD: PUT and DELETE photo succeed on a maths help row with blank answers and a row with empty 知识点', { meta: { guards: ['R320.75'] } }, async () => {
    w = await openPhotoWorld();
    saveAttempts(w.db, [
      toAttempt(attemptOf({ subject: 'math', skill: '加法', question: '3 + 4 =', student: '', correct: '', right: true, err: '' }), new Date(100), 'help-row'),
      toAttempt(attemptOf({ subject: 'math', skill: '', question: '填一填', student: '2', correct: '3', right: false, err: 'wrong' }), new Date(200), 'blank-skill'),
    ]);
    // Confirm PATCH fails with 400 on both rows, while PUT and DELETE photo return 200.
    expect((await w.app.inject({ method: 'PATCH', url: '/api/attempts/help-row', payload: { ...attemptOf({ subject: 'math', skill: '加法', question: '3 + 4 =', student: '', correct: '', right: true, err: '' }), day: '2026-12-25' } })).statusCode).toBe(400);
    expect((await w.app.inject({ method: 'PATCH', url: '/api/attempts/blank-skill', payload: { ...attemptOf({ subject: 'math', skill: '', question: '填一填', student: '2', correct: '3', right: false, err: 'wrong' }), day: '2026-12-25' } })).statusCode).toBe(400);
    for (const id of ['help-row', 'blank-skill']) {
      expect((await w.app.inject({ method: 'PUT', url: `/api/attempts/${id}/photo`, payload: { image: img2, mime: 'image/jpeg' } })).statusCode).toBe(200);
      expect((await w.app.inject({ method: 'DELETE', url: `/api/attempts/${id}/photo` })).statusCode).toBe(200);
    }
  });
});
