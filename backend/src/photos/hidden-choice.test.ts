import { afterEach, expect, it } from 'vitest';
import { b64, jpeg } from '../figures/test-images';
import { sameQuestion } from '../memory/question';
import { attemptOf, hashOf, openPhotoWorld, writeTrace, type World } from './test-helpers';

let w: World | undefined;
afterEach(async () => { await w?.close(); w = undefined; });

const page = jpeg(16, 16);
const hash = hashOf(b64(page));
const pageUrl = `/api/photos/${hash}.jpg`;
const old = '小明有5支铅笔，又买了3支，现在一共有几支铅笔呢？';
const left = '小明有5支铅笔，又买了3支，一共有几支铅笔？';
const right = '小明有5支铅笔，又买来3支，现在一共有几支笔呢？';

type Row = { id: string; question: string; photo?: { url: string } };
const check = async (world: World, ...questions: string[]): Promise<Row[]> => {
  await new Promise((resolve) => setTimeout(resolve, 5));
  const attempts = questions.map((question) => attemptOf({ worksheetId: hash.slice(0, 16), question }));
  const res = await world.app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts } });
  expect(res.json()).toEqual({ saved: questions.length });
  return (await world.app.inject('/api/attempts?size=100')).json().rows;
};

it('KEEP: removing a reworded row picture preserves an ambiguous hidden upload', { meta: { guards: ['R323.1'] } }, async () => {
  expect([sameQuestion(left, old), sameQuestion(right, old), sameQuestion(left, right)]).toEqual([true, true, false]);
  w = await openPhotoWorld([]);
  writeTrace(w.dataDir, `${hash}.jpg`, page);
  const [first] = await check(w, old);
  const upload = await w.app.inject({ method: 'PUT', url: `/api/attempts/${first.id}/photo`, payload: { image: b64(jpeg(24, 24)), mime: 'image/jpeg' } });
  const { photo } = upload.json() as { photo: { url: string } };
  const rows = await check(w, left, right);
  expect(rows.map((r) => [r.question, r.photo?.url]).toSorted()).toEqual([[left, pageUrl], [right, pageUrl]].toSorted());
  const remove = await w.app.inject({ method: 'DELETE', url: `/api/attempts/${rows[0].id}/photo` });
  expect(remove.statusCode).toBe(200);
  expect((await w.app.inject(photo.url)).statusCode).toBe(200);
  const deleted = await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: rows.map((r) => r.id) } });
  expect(deleted.json()).toEqual({ deleted: 2 });
  expect(await check(w, old)).toMatchObject([{ question: old, photo }]);
});
