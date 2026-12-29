import { judgingPage } from '../routes/reading-judging-fixture';
import { judgePhotoText } from './test-helpers';
import { afterEach, expect, it, vi } from 'vitest';
import { b64, jpeg } from '../figures/test-images';
import { linkPhotos } from './link';
import { attemptOf, hashOf, openPhotoWorld, type World } from './test-helpers';

let w: World | undefined;
afterEach(async () => { await w?.close(); w = undefined; });

const page = b64(jpeg(16, 16));
const otherPage = b64(jpeg(40, 40));
const owned = b64(jpeg(24, 24));
const replacement = b64(jpeg(32, 32));
const pageUrl = `/api/photos/${hashOf(page)}.jpg`;
const pageSource = { photo: hashOf(page).slice(0, 16) };
const question = 'Pick one:';
const lesson = (sentence = question) => JSON.stringify({ subject: 'english', points: [], questions: [
  { n: 1, sentence, options: ['yes', 'no'], kind: 'choose', answer: 'yes', meaning: '选一个', prompt: '选哪个？' },
] });
const reply = '{"reply":"Think again?"}';

type Row = { id: string; right: boolean; photo?: { url: string } } & Record<string, unknown>;
const request = async (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: object) => {
  const res = await w!.app.inject({ method, url, ...(payload ? { payload } : {}) });
  expect(res.statusCode, `${method} ${url}`).toBe(200);
  return res.json();
};
const rows = async () => (await request('GET', '/api/attempts?size=100')).rows as Row[];
const imageBody = (image: string) => ({ image, mime: 'image/jpeg' });
const upload = async (row: Row, image = owned) => (await request('PUT', `/api/attempts/${row.id}/photo`, imageBody(image))).photo;
const remove = (row: Row) => request('DELETE', `/api/attempts/${row.id}/photo`);
const markRight = (row: Row) => request('PATCH', `/api/attempts/${row.id}`, { ...row, right: true });
const sourceOf = (row: Row) => w!.db.prepare('SELECT photo FROM attempt_sources WHERE attempt_id = ?').get(row.id);
const forgetSources = () => w!.db.exec('DELETE FROM attempt_sources'); // simulate rows saved before the fix

const savePractice = async (text = question) => {
  const attempts = [attemptOf({ source: 'practice', subject: 'english', question: text, student: 'no', correct: 'yes', err: 'wrong' })];
  await request('POST', '/api/attempts', { attempts });
  return (await rows()).find((row) => row.question === text)!;
};

const readAgain = async (image = page, source = lesson()) => {
  await new Promise((resolve) => setTimeout(resolve, 5));
  const { id } = await request('POST', '/api/read', imageBody(image));
  const result = await judgePhotoText(w!, judgingPage(source, id), 'no');
  expect(result.mistake).toMatchObject({ saved: true });
  return (await rows())[0];
};

const readWithRemoval = async (clear: boolean) => {
  w = await openPhotoWorld([lesson(), reply, lesson(), reply]);
  const row = await savePractice();
  const photo = await upload(row);
  const reused = await readAgain();
  expect(reused).toMatchObject({ id: row.id, photo });
  await remove(reused);
  await markRight(reused); // a later mistake now saves a new row
  if (clear) expect(await request('DELETE', '/api/trace')).toMatchObject({ photos: 1 });
  const next = await readAgain();
  expect(next.id).not.toBe(row.id);
  expect(next.photo).toBeUndefined();
};

it('KEEP: a removal on a reused practice row follows a new reading of the photo', { meta: { guards: ['R323.2'] } }, async () => {
  await readWithRemoval(false);
});

it('KEEP: a reused practice row carries its removal even after clearing the call records', { meta: { guards: ['R323.3'] } }, async () => {
  await readWithRemoval(true);
});

it('KEEP: an upload on a reused practice row follows its first reading photo', { meta: { guards: ['R323.4'] } }, async () => {
  w = await openPhotoWorld([lesson(), reply, lesson(), reply, lesson(), reply]);
  const row = await savePractice();
  await remove(row);
  const first = await readAgain();
  expect(first.id).toBe(row.id);
  expect(first.photo).toBeUndefined();
  const photo = await upload(first, replacement);
  expect(await readAgain(otherPage)).toMatchObject({ id: row.id, photo });
  await markRight(row);
  const next = await readAgain();
  expect(next.id).not.toBe(row.id);
  expect(next.photo).toEqual(photo);
  expect(sourceOf(row)).toEqual(pageSource);
});

it('KEEP: startup records the first available reading photo of a practice row with an upload', { meta: { guards: ['R323.5'] } }, async () => {
  w = await openPhotoWorld([lesson(), reply, lesson(), reply]);
  const row = await savePractice();
  const photo = await upload(row);
  expect(await readAgain()).toMatchObject({ id: row.id, photo });
  expect(await readAgain(otherPage)).toMatchObject({ id: row.id, photo });
  forgetSources();
  const dir = w.dataDir;
  await w.close();
  w = await openPhotoWorld([], dir);
  expect(sourceOf(row)).toEqual(pageSource);
  expect(await rows()).toMatchObject([{ id: row.id, photo }]);
});

it('SAFE: a failed source write leaves other practice rows eligible for their reading photos', { meta: { guards: ['R323.6'] } }, async () => {
  const otherQuestion = 'What colour is the sky?';
  w = await openPhotoWorld([lesson(otherQuestion), reply, lesson(), reply]);
  const good = await savePractice(otherQuestion);
  await remove(good);
  await readAgain(page, lesson(otherQuestion));
  const bad = await savePractice();
  const badPhoto = await upload(bad);
  await readAgain();
  forgetSources();
  w.db.exec(`CREATE TRIGGER fail_source BEFORE INSERT ON attempt_sources WHEN NEW.attempt_id = '${bad.id}'
    BEGIN SELECT RAISE(ABORT, 'source failed'); END`);
  const warn = vi.fn();
  expect(linkPhotos(w.db, w.dataDir, warn)).toBe(0);
  expect(sourceOf(good)).toEqual(pageSource);
  expect(sourceOf(bad)).toBeUndefined();
  expect(warn.mock.calls).toEqual([[{ attemptId: bad.id, err: 'source failed' }, 'link photo failed']]);
  expect((await rows()).map((row) => [row.id, row.photo])).toEqual([[bad.id, badPhoto], [good.id, undefined]]);
});
