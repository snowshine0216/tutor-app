import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { b64, jpeg } from '../figures/test-images';
import { saveAttempts, toAttempt } from '../memory/attempts';
import { sameQuestion } from '../memory/question';
import { linkPhotos } from './link';
import { attemptOf, hashOf, openPhotoWorld, writeTrace, type World } from './test-helpers';

let w: World | undefined;
afterEach(async () => { await w?.close(); w = undefined; });

const img1 = b64(jpeg(16, 16));
const img2 = b64(jpeg(24, 24));
const img3 = b64(jpeg(32, 32));
const hash1 = hashOf(img1);
const ws1 = hash1.slice(0, 16);
const ws2 = '2222222222222222';
const hash2 = `${ws2}${hash1.slice(16)}`;
const qA = '小明原有5支铅笔，昨天又买了3支，请问现在一共有几支？';
const qB = '小明原有5支铅笔，昨天又买了3支，请问现在一共有多少支？';
const qC = '小明原有5支铅笔，昨天又买了3支，请问现在共有几支？';

const seed = (world: World, id: string, wsId: string | undefined, ts: number, question: string) =>
  saveAttempts(world.db, [toAttempt(attemptOf({ worksheetId: wsId, question }), new Date(ts), id)]);
const lineOf = (world: World, id: string) =>
  world.db.prepare('SELECT file, origin FROM attempt_photos WHERE attempt_id = ?').get(id) as { file: string; origin: string } | undefined;
const uploadOn = async (world: World, id: string, img: string) => {
  const res = await world.app.inject({ method: 'PUT', url: `/api/attempts/${id}/photo`, payload: { image: img, mime: 'image/jpeg' } });
  return String(res.json().photo.url).split('/').pop()!;
};
const removeOn = (world: World, id: string) => world.app.inject({ method: 'DELETE', url: `/api/attempts/${id}/photo` });

describe('B: newest earlier check wins across wording A -> B -> A', () => {
  it('KEEP: check 1 wording A upload, check 2 wording B upload, check 3 wording A keeps check 2 upload', { meta: { guards: ['R320.98'] } }, async () => {
    expect([sameQuestion(qA, qB), sameQuestion(qA, qC), sameQuestion(qB, qC)]).toEqual([true, true, true]);
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seed(w, 'keeper', undefined, 50, 'keep-img3');
    await uploadOn(w, 'keeper', img3);
    seed(w, 'c1', ws1, 100, qA); linkPhotos(w.db, w.dataDir); await uploadOn(w, 'c1', img3);
    seed(w, 'c2', ws1, 200, qB); linkPhotos(w.db, w.dataDir); const p2 = await uploadOn(w, 'c2', img2);
    seed(w, 'c3', ws1, 300, qA); linkPhotos(w.db, w.dataDir);
    expect(lineOf(w, 'c3')).toEqual({ file: p2, origin: 'parent' });
  });

  it('KEEP: check 1 wording A upload, check 2 wording B removal, check 3 wording A keeps removal', { meta: { guards: ['R320.99'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seed(w, 'keeper', undefined, 50, 'keep-img2');
    await uploadOn(w, 'keeper', img2);
    seed(w, 'c1', ws1, 100, qA); linkPhotos(w.db, w.dataDir); await uploadOn(w, 'c1', img2);
    seed(w, 'c2', ws1, 200, qB); linkPhotos(w.db, w.dataDir); await removeOn(w, 'c2');
    seed(w, 'c3', ws1, 300, qA); linkPhotos(w.db, w.dataDir);
    expect(lineOf(w, 'c3')).toEqual({ file: '', origin: 'none' });
  });

  it('KEEP: check 1 wording A removal, check 2 wording B upload, check 3 wording A keeps upload', { meta: { guards: ['R321.1'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seed(w, 'c1', ws1, 100, qA); linkPhotos(w.db, w.dataDir); await removeOn(w, 'c1');
    seed(w, 'c2', ws1, 200, qB); linkPhotos(w.db, w.dataDir); const p2 = await uploadOn(w, 'c2', img2);
    seed(w, 'c3', ws1, 300, qA); linkPhotos(w.db, w.dataDir);
    expect(lineOf(w, 'c3')).toEqual({ file: p2, origin: 'parent' });
  });

  it('KEEP: check 1 wording A upload, check 2 wording B sheet line, check 3 wording A gets sheet page', { meta: { guards: ['R321.2'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seed(w, 'c1', ws1, 100, qA); linkPhotos(w.db, w.dataDir); await uploadOn(w, 'c1', img2);
    seed(w, 'c2', ws1, 200, qB);
    w.db.prepare("INSERT INTO attempt_photos (attempt_id, file, origin) VALUES ('c2', ?, 'sheet')").run(`${hash1}.jpg`);
    seed(w, 'c3', ws1, 300, qA); linkPhotos(w.db, w.dataDir);
    expect(lineOf(w, 'c3')).toEqual({ file: `${hash1}.jpg`, origin: 'sheet' });
  });
});

const assertBothRewordedSheet = async (world: World, qBase: string, qLeft: string, qRight: string) => {
  expect([sameQuestion(qBase, qLeft), sameQuestion(qBase, qRight), sameQuestion(qLeft, qRight)]).toEqual([true, true, false]);
  seed(world, 'old', ws1, 100, qBase); linkPhotos(world.db, world.dataDir); await uploadOn(world, 'old', img2);
  seed(world, 'new-1', ws1, 200, qLeft); seed(world, 'new-2', ws1, 200, qRight); linkPhotos(world.db, world.dataDir);
  expect(lineOf(world, 'new-1')).toEqual({ file: `${hash1}.jpg`, origin: 'sheet' });
  expect(lineOf(world, 'new-2')).toEqual({ file: `${hash1}.jpg`, origin: 'sheet' });
};

const assertExactWinsOverReworded = async (world: World, qBase: string, qLeft: string) => {
  writeTrace(world.dataDir, `${hash2}.jpg`, jpeg(16, 16));
  seed(world, 'old2', ws2, 100, qBase); linkPhotos(world.db, world.dataDir); const p2 = await uploadOn(world, 'old2', img3);
  seed(world, 'a-reword2', ws2, 200, qLeft); seed(world, 'z-exact2', ws2, 200, qBase); linkPhotos(world.db, world.dataDir);
  expect(lineOf(world, 'z-exact2')).toEqual({ file: p2, origin: 'parent' });
  expect(lineOf(world, 'a-reword2')).toBeUndefined();
  const ws3 = '3333333333333333';
  writeTrace(world.dataDir, `${ws3}${hash1.slice(16)}.jpg`, jpeg(16, 16));
  seed(world, 'old3', ws3, 100, qBase); linkPhotos(world.db, world.dataDir); const p3 = await uploadOn(world, 'old3', img3);
  seed(world, 'a-exact3', ws3, 200, qBase); seed(world, 'z-reword3', ws3, 200, qLeft); linkPhotos(world.db, world.dataDir);
  // Here 答题记录 hides the exact twin, so the visible reworded row keeps the parent's picture.
  expect(lineOf(world, 'z-reword3')).toEqual({ file: p3, origin: 'parent' });
  expect(lineOf(world, 'a-exact3')).toBeUndefined();
};

describe('D & E: ambiguous new rows and surviving rewording breakages', () => {
  it('KEEP: two reworded new rows fitting one old row get sheet page, unless one has exact text', { meta: { guards: ['R321.3'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    // Non-transitive Dice pair: both fit qBase (>= 0.8) and differ from each other (< 0.8), so both are visible.
    const qBase = '小明每天读5页新书，一共读了3天，共几页？';
    const qLeft = '小红每天读5页新书，一共读了3天，共几页？';
    const qRight = '小明每天读5页新书，一共读了3天，几页呀？';
    await assertBothRewordedSheet(w, qBase, qLeft, qRight);
    await assertExactWinsOverReworded(w, qBase, qLeft);
  });

  it('KEEP: reworded match refuses multiple candidates when all carry parent photos', { meta: { guards: ['R321.4'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seed(w, 'old-1', ws1, 100, qA); seed(w, 'old-2', ws1, 100, qC); linkPhotos(w.db, w.dataDir);
    await uploadOn(w, 'old-1', img2); await uploadOn(w, 'old-2', img3);
    seed(w, 'new-1', ws1, 200, qB); linkPhotos(w.db, w.dataDir);
    expect(lineOf(w, 'new-1')).toEqual({ file: `${hash1}.jpg`, origin: 'sheet' });
  });

  it('KEEP: reworded match uses newest earlier check instead of oldest', { meta: { guards: ['R321.5'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seed(w, 'c1', ws1, 100, qA); linkPhotos(w.db, w.dataDir); await removeOn(w, 'c1');
    seed(w, 'c2', ws1, 200, qB); linkPhotos(w.db, w.dataDir); const p2 = await uploadOn(w, 'c2', img2);
    seed(w, 'c3', ws1, 300, qC); linkPhotos(w.db, w.dataDir);
    expect(lineOf(w, 'c3')).toEqual({ file: p2, origin: 'parent' });
  });

  it('KEEP: reworded match ignores deleted rows', { meta: { guards: ['R321.6'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seed(w, 'del-1', ws1, 100, qA); linkPhotos(w.db, w.dataDir); await removeOn(w, 'del-1');
    w.db.prepare('INSERT INTO deleted_attempts (id) VALUES (?)').run('del-1');
    seed(w, 'new-1', ws1, 200, qB); linkPhotos(w.db, w.dataDir);
    expect(lineOf(w, 'new-1')).toEqual({ file: `${hash1}.jpg`, origin: 'sheet' });
    writeTrace(w.dataDir, `${hash2}.jpg`, jpeg(16, 16));
    seed(w, 'a1', ws2, 100, qA); linkPhotos(w.db, w.dataDir); const p2 = await uploadOn(w, 'a1', img2);
    seed(w, 'a2-del', ws2, 200, qB);
    w.db.prepare("INSERT INTO attempt_photos (attempt_id, file, origin) VALUES ('a2-del', '', 'none')").run();
    w.db.prepare('INSERT INTO deleted_attempts (id) VALUES (?)').run('a2-del');
    seed(w, 'a3', ws2, 300, qC); linkPhotos(w.db, w.dataDir);
    expect(existsSync(join(w.dataDir, 'photos', p2))).toBe(true);
    expect(lineOf(w, 'a3')).toEqual({ file: p2, origin: 'parent' });
  });

  it('KEEP: a question missing from the newest earlier check takes the choice from the check before it', { meta: { guards: ['R321.11'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seed(w, 'c1', ws1, 100, qA); linkPhotos(w.db, w.dataDir); await removeOn(w, 'c1');
    seed(w, 'c2-other', ws1, 200, '给“大”注音'); linkPhotos(w.db, w.dataDir);
    seed(w, 'c3-exact', ws1, 300, qA); linkPhotos(w.db, w.dataDir);
    expect(lineOf(w, 'c3-exact')).toEqual({ file: '', origin: 'none' });
    seed(w, 'c4-other', ws1, 400, '给“大”注音'); linkPhotos(w.db, w.dataDir);
    seed(w, 'c5-reworded', ws1, 500, qB); linkPhotos(w.db, w.dataDir);
    expect(lineOf(w, 'c5-reworded')).toEqual({ file: '', origin: 'none' });
  });
});
