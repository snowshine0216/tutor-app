import { judgingPage } from '../routes/reading-judging-fixture';
import { judgePhotoText } from './test-helpers';
// T127: a choice on one photo must not follow a later reading of another photo (P6).
import { afterEach, expect, it, vi } from 'vitest';
import { b64, jpeg } from '../figures/test-images';
import { saveAttempts, toAttempt } from '../memory/attempts';
import { linkPhotos } from './link';
import { attemptOf, hashOf, openPhotoWorld, writeTrace, type World } from './test-helpers';

let w: World | undefined;
afterEach(async () => { await w?.close(); w = undefined; });

const page1 = b64(jpeg(16, 16));
const page2 = b64(jpeg(40, 40));
const owned = b64(jpeg(24, 24));
const url1 = `/api/photos/${hashOf(page1)}.jpg`;
const url2 = `/api/photos/${hashOf(page2)}.jpg`;
const ws1 = hashOf(page1).slice(0, 16);
const wsOwned = hashOf(owned).slice(0, 16);
const question = 'Pick one:';
const lesson = JSON.stringify({ subject: 'english', points: [], questions: [
  { n: 1, sentence: question, options: ['yes', 'no'], kind: 'choose', answer: 'yes', meaning: '选一个', prompt: '选哪个？' },
] });
const reply = '{"reply":"Think again?"}';

type Row = { id: string; right: boolean; photo?: { url: string } } & Record<string, unknown>;
const request = async (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: object) => {
  const res = await w!.app.inject({ method, url, ...(payload ? { payload } : {}) });
  expect(res.statusCode, `${method} ${url}`).toBe(200);
  return res.json();
};
const first = async () => ((await request('GET', '/api/attempts?size=100')).rows as Row[])[0];
const later = () => new Promise((resolve) => setTimeout(resolve, 5));
const imageBody = (image: string) => ({ image, mime: 'image/jpeg' });
const upload = async (row: Row) => (await request('PUT', `/api/attempts/${row.id}/photo`, imageBody(owned))).photo as { url: string };
const remove = (row: Row) => request('DELETE', `/api/attempts/${row.id}/photo`);
const markRight = (row: Row) => request('PATCH', `/api/attempts/${row.id}`, { ...row, right: true });

const readPhoto = async (image: string) => {
  await later();
  const { id } = await request('POST', '/api/read', imageBody(image));
  expect((await judgePhotoText(w!, judgingPage(lesson, id), 'no')).mistake).toMatchObject({ saved: true });
  return first();
};

const readingSavedAfterClear = async () => {
  w = await openPhotoWorld([lesson, reply, lesson, reply, lesson, reply]);
  await later();
  const { id } = await request('POST', '/api/read', imageBody(page1));
  await request('DELETE', '/api/trace');
  await judgePhotoText(w!, judgingPage(lesson, id), 'no');
  const row = await first();
  expect(row.photo).toBeUndefined();
  return row;
};

const checkP1 = async (id: string) => {
  writeTrace(w!.dataDir, `${hashOf(page1)}.jpg`, jpeg(16, 16));
  saveAttempts(w!.db, [toAttempt(attemptOf({ subject: 'english', worksheetId: ws1, question }), new Date(), id)]);
};

const nextOfP2 = async (used: Row) => {
  await markRight(used);
  const next = await readPhoto(page2);
  expect(next.id).not.toBe(used.id);
  return next;
};

it('KEEP: an upload on a 拍照读题 row saved after clearing does not count for another photo', { meta: { guards: ['R323.11'] } }, async () => {
  const row = await readingSavedAfterClear();
  await upload(row);
  const reused = await readPhoto(page2);
  expect(reused.id).toBe(row.id);
  expect((await nextOfP2(reused)).photo).toEqual({ url: url2 });
});

it('KEEP: a removal on a 拍照读题 row saved after clearing does not count for another photo', { meta: { guards: ['R323.12'] } }, async () => {
  const row = await readingSavedAfterClear();
  await remove(row);
  const reused = await readPhoto(page2);
  expect(reused.id).toBe(row.id);
  expect((await nextOfP2(reused)).photo).toEqual({ url: url2 });
});

it('KEEP: a 检查 row that carried its own photo removal does not count for another photo', { meta: { guards: ['R323.13'] } }, async () => {
  w = await openPhotoWorld([lesson, reply, lesson, reply]);
  writeTrace(w.dataDir, `${hashOf(page1)}.jpg`, jpeg(16, 16));
  await later();
  await request('POST', '/api/attempts', { attempts: [attemptOf({ subject: 'english', worksheetId: ws1, question })] });
  await remove(await first());
  await markRight(await first());
  await checkP1('check-2');
  const reused = await readPhoto(page2);
  expect(reused).toMatchObject({ id: 'check-2' });
  expect(reused.photo).toBeUndefined();
  expect((await nextOfP2(reused)).photo).toEqual({ url: url2 });
});

it('KEEP: a 检查 row that copied its own photo page does not count for another photo', { meta: { guards: ['R323.14'] } }, async () => {
  w = await openPhotoWorld([lesson, reply, lesson, reply]);
  await checkP1('check-1');
  const reused = await readPhoto(page2);
  expect(reused).toMatchObject({ id: 'check-1', photo: { url: url1 } });
  await upload(reused);
  expect((await nextOfP2(reused)).photo).toEqual({ url: url2 });
});

it('KEEP: a 检查 row without a line takes the upload already made on the reading photo', { meta: { guards: ['R323.15'] } }, async () => {
  w = await openPhotoWorld([lesson, reply, lesson, reply]);
  const chosen = await upload(await readPhoto(page2));
  await markRight(await first());
  await checkP1('check-1');
  expect(await readPhoto(page2)).toMatchObject({ id: 'check-1', photo: chosen });
});

const otherQuestion = 'Say one:';
const otherLesson = JSON.stringify({ subject: 'english', points: [], questions: [
  { n: 1, sentence: otherQuestion, options: ['yes', 'no'], kind: 'choose', answer: 'yes', meaning: '说一个', prompt: '说哪个？' },
] });
const listed = async () => (await request('GET', '/api/attempts?size=100')).rows as Row[];
const saveBareCheck = async (text: string, worksheetId: string) => {
  await later();
  await request('POST', '/api/attempts', { attempts: [attemptOf({ subject: 'english', worksheetId, question: text })] });
  return (await listed()).find((row) => row.question === text)!;
};
const readQuestion = async (text: string) => {
  await later();
  const { id } = await request('POST', '/api/read', imageBody(page2));
  expect((await judgePhotoText(w!, judgingPage(text === question ? lesson : otherLesson, id), 'no')).mistake).toMatchObject({ saved: true });
  return (await listed()).find((row) => row.question === text)!;
};
const twoReusedChecks = async () => {
  w = await openPhotoWorld([lesson, reply, otherLesson, reply]);
  const older = await saveBareCheck(question, ws1);
  const newer = await saveBareCheck(otherQuestion, wsOwned);
  expect(await readQuestion(question)).toMatchObject({ id: older.id });
  expect(await readQuestion(otherQuestion)).toMatchObject({ id: newer.id });
  w.db.exec('DELETE FROM attempt_photos; DELETE FROM attempt_sources');
  return { older, newer };
};

it('SAFE: a failed source write of one reused 检查 row still links the other', { meta: { guards: ['R323.16'] } }, async () => {
  const { older, newer } = await twoReusedChecks();
  w!.db.exec(`CREATE TRIGGER fail_source BEFORE INSERT ON attempt_sources WHEN NEW.attempt_id = '${newer.id}'
    BEGIN SELECT RAISE(ABORT, 'source failed'); END`);
  const warn = vi.fn();
  expect(linkPhotos(w!.db, w!.dataDir, warn)).toBe(1);
  expect((await listed()).find((row) => row.id === older.id)?.photo).toEqual({ url: url2 });
  expect(warn.mock.calls).toEqual([[{ attemptId: newer.id, err: 'source failed' }, 'link photo failed']]);
});
