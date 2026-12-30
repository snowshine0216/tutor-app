import { afterEach, expect, it } from 'vitest';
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

// Non-transitive Dice pair around qBase: both fit qBase (>= 0.8) and differ from each other (< 0.8), so both stay visible.
const qBase = '小明每天读5页新书，一共读了3天，共几页？';
const qLeft = '小红每天读5页新书，一共读了3天，共几页？';
const qRight = '小明每天读5页新书，一共读了3天，几页呀？';

const seed = (world: World, id: string, ts: number, question: string, failCount = 1) =>
  saveAttempts(world.db, [{ ...toAttempt(attemptOf({ worksheetId: ws1, question }), new Date(ts), id), failCount }]);
const lineOf = (world: World, id: string) =>
  world.db.prepare('SELECT file, origin FROM attempt_photos WHERE attempt_id = ?').get(id) as { file: string; origin: string } | undefined;
const uploadOn = (world: World, id: string, img: string) =>
  world.app.inject({ method: 'PUT', url: `/api/attempts/${id}/photo`, payload: { image: img, mime: 'image/jpeg' } });

const seedCheckOne = (world: World) => {
  seed(world, 'c1-right', 200, qRight);
  seed(world, 'c1-left', 300, qLeft, 2);
  world.db.prepare('INSERT INTO attempt_checks (attempt_id, ts) VALUES (?, ?)').run('c1-left', 200);
};

it('SHEET: editing a refreshed row photo never deletes a hidden twin claimed by a visible sibling of the same check', { meta: { guards: ['R398.6'] } }, async () => {
  expect([sameQuestion(qBase, qLeft), sameQuestion(qBase, qRight), sameQuestion(qLeft, qRight)]).toEqual([true, true, false]);
  w = await openPhotoWorld();
  writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
  seed(w, 'old-base', 100, qBase);
  linkPhotos(w.db, w.dataDir);
  expect((await uploadOn(w, 'old-base', img2)).statusCode).toBe(200);
  const oldLine = lineOf(w, 'old-base');
  expect(oldLine?.origin).toBe('parent');
  seedCheckOne(w);
  linkPhotos(w.db, w.dataDir);
  expect(lineOf(w, 'c1-right')).toEqual({ file: `${hash1}.jpg`, origin: 'sheet' });
  expect((await uploadOn(w, 'c1-left', img3)).statusCode).toBe(200);
  expect(lineOf(w, 'old-base')).toEqual(oldLine);
});
