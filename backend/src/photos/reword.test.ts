import { afterEach, describe, expect, it } from 'vitest';
import { b64, jpeg } from '../figures/test-images';
import { saveAttempts, toAttempt } from '../memory/attempts';
import { linkPhotos } from './link';
import { attemptOf, hashOf, openPhotoWorld, writeTrace, type World } from './test-helpers';

let w: World | undefined;
afterEach(async () => { await w?.close(); w = undefined; });

const img1 = b64(jpeg(16, 16));
const img2 = b64(jpeg(24, 24));
const img3 = b64(jpeg(32, 32));
const hash1 = hashOf(img1);
const ws1 = hash1.slice(0, 16);

const seed = (world: World, id: string, wsId: string, ts: number, question: string) =>
  saveAttempts(world.db, [toAttempt(attemptOf({ worksheetId: wsId, question }), new Date(ts), id)]);
const lineOf = (world: World, id: string) =>
  world.db.prepare('SELECT file, origin FROM attempt_photos WHERE attempt_id = ?').get(id) as { file: string; origin: string } | undefined;

const verifyNoSwapBetweenTwoSimilar = async (world: World, q1: string, q2: string) => {
  seed(world, 'old-1', ws1, 100, q1);
  seed(world, 'old-2', ws1, 100, q2);
  linkPhotos(world.db, world.dataDir);
  const up = await world.app.inject({ method: 'PUT', url: '/api/attempts/old-1/photo', payload: { image: img2, mime: 'image/jpeg' } });
  const parentFile = String(up.json().photo.url).split('/').pop()!;
  await world.app.inject({ method: 'DELETE', url: '/api/attempts/old-2/photo' });
  seed(world, 'new-1', ws1, 200, '小明原有5支铅笔，又买了3支，现在有多少支？');
  seed(world, 'new-2', ws1, 200, q2);
  linkPhotos(world.db, world.dataDir);
  expect(lineOf(world, 'new-1')).toEqual({ file: `${hash1}.jpg`, origin: 'sheet' });
  expect(lineOf(world, 'new-2')).toEqual({ file: '', origin: 'none' });
  expect(lineOf(world, 'new-1')?.file).not.toBe(parentFile);
};

const verifyNoShareWithExactSibling = async (world: World, q1: string) => {
  const ws2 = '1111111111111111';
  seed(world, 'old-solo', ws2, 100, q1);
  writeTrace(world.dataDir, `${ws2}${hash1.slice(16)}.jpg`, jpeg(16, 16));
  linkPhotos(world.db, world.dataDir);
  await world.app.inject({ method: 'PUT', url: '/api/attempts/old-solo/photo', payload: { image: img3, mime: 'image/jpeg' } });
  seed(world, 'new-exact', ws2, 200, q1);
  seed(world, 'new-reword', ws2, 200, '小明原有5支铅笔，又买了3支，一共有多少支？');
  linkPhotos(world.db, world.dataDir);
  // 答题记录 shows only one of two rows this alike: that one keeps the parent's picture, the hidden twin gets no line.
  const origins = ['new-exact', 'new-reword'].map((id) => lineOf(world, id)?.origin);
  expect(origins.filter((o) => o === 'parent')).toHaveLength(1);
  expect(origins.filter((o) => o === undefined)).toHaveLength(1);
};

describe('reworded question carry-over (item 3 / P4)', () => {
  it('KEEP: reworded question 有几支 to 有多少支 keeps a removal (none)', { meta: { guards: ['R320.76'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seed(w, 'r1', ws1, 100, '小明原有5支铅笔，又买了3支，现在一共有几支？');
    linkPhotos(w.db, w.dataDir);
    await w.app.inject({ method: 'DELETE', url: '/api/attempts/r1/photo' });
    seed(w, 'r2', ws1, 200, '小明原有5支铅笔，又买了3支，现在一共有多少支？');
    linkPhotos(w.db, w.dataDir);
    expect(lineOf(w, 'r2')).toEqual({ file: '', origin: 'none' });
  });

  it('KEEP: reworded question 有几支 to 有多少支 keeps an uploaded parent picture', { meta: { guards: ['R320.77'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seed(w, 'r1', ws1, 100, '小明原有5支铅笔，又买了3支，现在一共有几支？');
    linkPhotos(w.db, w.dataDir);
    const up = await w.app.inject({ method: 'PUT', url: '/api/attempts/r1/photo', payload: { image: img2, mime: 'image/jpeg' } });
    const parentFile = String(up.json().photo.url).split('/').pop()!;
    seed(w, 'r2', ws1, 200, '小明原有5支铅笔，又买了3支，现在一共有多少支？');
    linkPhotos(w.db, w.dataDir);
    expect(lineOf(w, 'r2')).toEqual({ file: parentFile, origin: 'parent' });
  });

  it('KEEP: two similar questions on one sheet never swap or share a picture', { meta: { guards: ['R320.78'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    const q1 = '小明原有5支铅笔，又买了3支，一共有几支？';
    const q2 = '小明原有5支铅笔，又买了3支，共有几支？';
    await verifyNoSwapBetweenTwoSimilar(w, q1, q2);
    await verifyNoShareWithExactSibling(w, q1);
  });

  it('KEEP: reworded question with different numbers never matches and gets the sheet page', { meta: { guards: ['R320.79'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seed(w, 'r1', ws1, 100, '小明原有5支铅笔，又买了3支，现在一共有几支？');
    linkPhotos(w.db, w.dataDir);
    await w.app.inject({ method: 'DELETE', url: '/api/attempts/r1/photo' });
    seed(w, 'r2', ws1, 200, '小明原有6支铅笔，又买了3支，现在一共有多少支？');
    linkPhotos(w.db, w.dataDir);
    expect(lineOf(w, 'r2')).toEqual({ file: `${hash1}.jpg`, origin: 'sheet' });
  });
});
