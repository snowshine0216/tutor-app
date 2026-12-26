// T127 fresh review: a hidden near-duplicate never decides a carry-over, and reading rows from before reading_sessions get their page.
import { afterEach, describe, expect, it } from 'vitest';
import { b64, jpeg } from '../figures/test-images';
import { saveAttempts, toAttempt } from '../memory/attempts';
import { linkPhotos } from './link';
import { attemptOf, hashOf, openPhotoWorld, photoFiles, writeTrace, type World } from './test-helpers';

let w: World | undefined;
afterEach(async () => { await w?.close(); w = undefined; });

const page = jpeg(16, 16);
const own = b64(jpeg(24, 24));
const pageHash = hashOf(b64(page));
const ws = pageHash.slice(0, 16);
const qA = '小明原有5支铅笔，昨天又买了3支，请问现在一共有几支？';
const qB = '小明原有5支铅笔，昨天又买了3支，请问现在一共有多少支？';
const qC = '小明原有5支铅笔，昨天又买了3支，请问现在共有几支？';

type Row = { id: string; photo?: { url: string } };
const rowsOf = async (x: World) => (await x.app.inject('/api/attempts?size=100')).json().rows as Row[];
const check = (x: World, ts: number, questions: readonly (readonly [string, string])[]) => {
  questions.forEach(([id, question]) => saveAttempts(x.db, [toAttempt(attemptOf({ worksheetId: ws, question }), new Date(ts), id)]));
  linkPhotos(x.db, x.dataDir);
};
const upload = async (x: World, id: string) =>
  (await x.app.inject({ method: 'PUT', url: `/api/attempts/${id}/photo`, payload: { image: own, mime: 'image/jpeg' } })).json().photo.url as string;
const remove = (x: World, id: string) => x.app.inject({ method: 'DELETE', url: `/api/attempts/${id}/photo` });

const onTwins = async <T>(x: World, act: (x: World, id: string) => Promise<T>): Promise<T> => {
  writeTrace(x.dataDir, `${pageHash}.jpg`, page);
  check(x, 100, [['old-1', qA], ['old-2', qB]]);
  expect((await rowsOf(x)).map((r) => r.id)).toEqual(['old-2']);
  return act(x, 'old-2');
};

describe('KEEP: a hidden near-duplicate of the earlier check never decides', () => {
  it('KEEP: a removed picture stays removed when the other near-duplicate is shown after the re-check', { meta: { guards: ['R321.13'] } }, async () => {
    w = await openPhotoWorld();
    await onTwins(w, remove);
    check(w, 200, [['new-1', qA], ['new-0', qB]]);
    expect(await rowsOf(w)).toMatchObject([{ id: 'new-1' }]);
    expect((await rowsOf(w))[0].photo).toBeUndefined();
  });

  it('KEEP: an uploaded picture stays when the other near-duplicate is shown, and no file is left behind', { meta: { guards: ['R321.14'] } }, async () => {
    w = await openPhotoWorld();
    const url = await onTwins(w, upload);
    check(w, 200, [['new-1', qA], ['new-0', qB]]);
    expect(await rowsOf(w)).toMatchObject([{ id: 'new-1', photo: { url } }]);
    expect(photoFiles(w.dataDir)).toContain(url.split('/').pop());
    await remove(w, 'new-1');
    expect(photoFiles(w.dataDir)).not.toContain(url.split('/').pop());
  });

  it('KEEP: a third wording that fits both near-duplicates carries the choice of the shown one', { meta: { guards: ['R321.15'] } }, async () => {
    w = await openPhotoWorld();
    const url = await onTwins(w, upload);
    check(w, 200, [['new-1', qC]]);
    expect(await rowsOf(w)).toMatchObject([{ id: 'new-1', photo: { url } }]);
  });

  it('KEEP: a removal survives when the shown row of the next check was deleted and its near-duplicate stayed hidden', { meta: { guards: ['R321.17'] } }, async () => {
    w = await openPhotoWorld();
    await onTwins(w, remove);
    check(w, 200, [['mid-1', qA], ['mid-2', qB]]);
    expect((await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: ['mid-2'] } })).statusCode).toBe(200);
    check(w, 300, [['new-1', qB]]);
    expect((await rowsOf(w)).find((r) => r.id === 'new-1')).toBeDefined();
    expect((await rowsOf(w)).find((r) => r.id === 'new-1')?.photo).toBeUndefined();
  });

  it('KEEP: a check whose linking failed never undoes the choice of the check before it', { meta: { guards: ['R321.18'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${pageHash}.jpg`, page);
    check(w, 100, [['c1', qA]]);
    await remove(w, 'c1');
    saveAttempts(w.db, [toAttempt(attemptOf({ worksheetId: ws, question: qA }), new Date(200), 'c2')]); // saved, never linked
    check(w, 300, [['c3', qA]]);
    expect(await rowsOf(w)).toMatchObject([{ id: 'c3' }]);
    expect((await rowsOf(w))[0].photo).toBeUndefined();
  });
});

describe('LINK: reading rows saved before reading_sessions existed', () => {
  it('LINK: a 拍照读题 row without a reading_sessions line gets its page at the next start', { meta: { guards: ['R321.16'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${pageHash}.jpg`, page);
    saveAttempts(w.db, [toAttempt(attemptOf({ subject: 'english', question: 'Which apple?' }), new Date(100), 'reading-lessonA-1')]);
    w.db.prepare("INSERT INTO usage (ts, kind, provider, model, purpose, currency, ok, ref, meta) VALUES (50, 'brain', 'fake', 'fake', 'read', 'CNY', 1, 'lessonA', ?)")
      .run(JSON.stringify({ images: [`${pageHash}.jpg`] }));
    const dir = w.dataDir;
    await w.close();
    w = await openPhotoWorld([], dir);
    expect(await rowsOf(w)).toMatchObject([{ id: 'reading-lessonA-1', photo: { url: `/api/photos/${pageHash}.jpg` } }]);
  });
});
