import { readingPage as judgingPage } from '../routes/reading-test-helper';
import { reviewPhoto, seedRightPhoto } from './test-helpers';
// T127: the parent's picture choice belongs to the photo and the question, on 拍照读题 as on 检查 (P4).
import { afterEach, describe, expect, it } from 'vitest';
import { b64, jpeg } from '../figures/test-images';
import { sameQuestion } from '../memory/question';
import { attemptOf, hashOf, openPhotoWorld, photoFiles, writeTrace, type World } from './test-helpers';

let w: World | undefined;
afterEach(async () => { await w?.close(); w = undefined; });

const page = b64(jpeg(16, 16));
const own = b64(jpeg(24, 24));
const hash = hashOf(page);
const pageUrl = `/api/photos/${hash}.jpg`;
const lesson = JSON.stringify({ subject: 'english', points: [], questions: [
  { n: 1, sentence: 'Pick one:', options: ['yes', 'no'], kind: 'choose', answer: 'yes', meaning: '选一个', prompt: '选哪个？' }] });
const reply = '{"reply":"Think again?"}';

type Row = { id: string; right: boolean; photo?: { url: string } } & Record<string, unknown>;
const call = async (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
  (await w!.app.inject({ method, url, ...(payload ? { payload } : {}) })).json();
const first = async () => ((await call('GET', '/api/attempts?size=100')).rows as Row[])[0];
const later = () => new Promise((r) => setTimeout(r, 5));
const readAndReview = async () => {
  await later();
  reviewPhoto(w!, judgingPage(lesson, (await call('POST', '/api/read', { image: page, mime: 'image/jpeg' })).id));
  return first();
};
const readRightWithHelp = async () => {
  await later();
  seedRightPhoto(w!, (await call('POST', '/api/read', { image: page, mime: 'image/jpeg' })).id, 'Pick one:', 'yes', 'yes');
  return first();
};
const removeOn = (row: Row) => call('DELETE', `/api/attempts/${row.id}/photo`);
const uploadOn = async (row: Row) => (await call('PUT', `/api/attempts/${row.id}/photo`, { image: own, mime: 'image/jpeg' })).photo.url as string;
const open = async () => { w = await openPhotoWorld([lesson, lesson]); };

describe('KEEP: a second reading of the same photo', () => {
  it('KEEP: a removal on a row the app marked right survives a new mistake on the same photo', { meta: { guards: ['R321.19'] } }, async () => {
    await open();
    const row = await readRightWithHelp();
    expect(row).toMatchObject({ right: true, photo: { url: pageUrl } });
    await removeOn(row);
    const next = await readAndReview();
    expect(next.id).not.toBe(row.id);
    expect(next.photo).toBeUndefined();
  });

  it('KEEP: an upload on a row the app marked right survives a new mistake on the same photo', { meta: { guards: ['R321.20'] } }, async () => {
    await open();
    const row = await readRightWithHelp();
    const url = await uploadOn(row);
    const next = await readAndReview();
    expect(next.id).not.toBe(row.id);
    expect(next.photo).toEqual({ url });
  });

  it.each([
    ['marks the row right', { right: true, err: '' }],
    ['corrects the subject', { subject: 'chinese' }],
  ])('KEEP: a removal survives a second reading after the parent %s', { meta: { guards: ['R321.21'], cases: [
    'KEEP: a second reading of the same photo KEEP: a removal survives a second reading after the parent marks the row right',
    'KEEP: a second reading of the same photo KEEP: a removal survives a second reading after the parent corrects the subject',
  ] } }, async (_, change) => {
    await open();
    const row = await readAndReview();
    await removeOn(row);
    await call('PATCH', `/api/attempts/${row.id}`, { ...row, ...change });
    const next = await readAndReview();
    expect(next.id).not.toBe(row.id);
    expect(next.photo).toBeUndefined();
  });

  it('KEEP: a removal survives clearing the call records and a restart before the second reading', { meta: { guards: ['R321.22'] } }, async () => {
    await open();
    await removeOn(await readRightWithHelp());
    await call('DELETE', '/api/trace');
    const dir = w!.dataDir;
    await w!.close();
    w = await openPhotoWorld([lesson, reply], dir);
    const next = await readAndReview();
    expect(next).toMatchObject({ right: false });
    expect(next.photo).toBeUndefined();
  });
});

describe('KEEP: the same photo in 拍照读题 and 检查', () => {
  it('KEEP: a removal on a 拍照读题 row survives checking the same photo in 检查', { meta: { guards: ['R321.23'] } }, async () => {
    await open();
    const row = await readAndReview();
    await removeOn(row);
    await later();
    await call('POST', '/api/attempts', { attempts: [attemptOf({ subject: 'english', worksheetId: hash.slice(0, 16), question: 'Pick one:' })] });
    expect((await first()).id).not.toBe(row.id);
    expect((await first()).photo).toBeUndefined();
  });

  it('LINK: another question on the same photo still gets the page', { meta: { guards: ['R321.24'] } }, async () => {
    await open();
    await removeOn(await readAndReview());
    await later();
    await call('POST', '/api/attempts', { attempts: [attemptOf({ subject: 'english', worksheetId: hash.slice(0, 16), question: 'What colour is the sky?' })] });
    expect((await first()).photo).toEqual({ url: pageUrl });
  });
});

describe('KEEP and LINK: an older row the app uses again for a new mistake', () => {
  const page2 = b64(jpeg(40, 40));
  const checked = async (right: boolean) => {
    await later();
    await call('POST', '/api/attempts', { attempts: ['Pick one:', 'What colour is the sky?'].map((question) =>
      attemptOf({ subject: 'english', worksheetId: hash.slice(0, 16), question, right, err: right ? '' : 'wrong' })) });
    return ((await call('GET', '/api/attempts?size=100')).rows as Row[]).find((r) => r.question === 'Pick one:')!;
  };

  it.each([
    ['removal', removeOn, false], ['upload', uploadOn, true],
  ] as const)('KEEP: the %s on the shown row also counts for the hidden older row', { meta: { guards: ['R321.25'], cases: [
    'KEEP and LINK: an older row the app uses again for a new mistake KEEP: the removal on the shown row also counts for the hidden older row',
    'KEEP and LINK: an older row the app uses again for a new mistake KEEP: the upload on the shown row also counts for the hidden older row',
  ] } }, async (_, change, hasPhoto) => {
    await open();
    const old = await readAndReview();
    const shown = await checked(true);
    expect(shown.id).not.toBe(old.id);
    const url = await change(shown);
    const next = await readAndReview();
    expect(next).toMatchObject({ id: old.id, right: false });
    expect(next.photo).toEqual(hasPhoto ? { url } : undefined);
  });

  it('LINK: a 检查 row whose photo is gone gets the page of a new reading that uses the row again', { meta: { guards: ['R321.26'] } }, async () => {
    w = await openPhotoWorld([lesson, reply]);
    await call('POST', '/api/attempts', { attempts: [attemptOf({ subject: 'english', worksheetId: hash.slice(0, 16), question: 'Pick one:', err: 'wrong' })] });
    const old = await first();
    expect(old.photo).toBeUndefined();
    await later();
    const { id } = await call('POST', '/api/read', { image: page2, mime: 'image/jpeg' });
    reviewPhoto(w!, judgingPage(lesson, id));
    expect(await first()).toMatchObject({ id: old.id, photo: { url: `/api/photos/${hashOf(page2)}.jpg` } });
  });
});

const check = async (question: string, right: boolean) => {
  await later();
  await call('POST', '/api/attempts', { attempts: [attemptOf({ subject: 'english', worksheetId: hash.slice(0, 16), question, right, err: right ? '' : 'wrong' })] });
  return first();
};
const shownAgain = async (before: typeof removeOn | undefined, change: typeof removeOn | typeof uploadOn, clear = false) => {
  await open();
  const old = await readAndReview();
  if (before) await before(old);
  const url = await change(await check('Pick one:', true));
  if (clear) await call('DELETE', '/api/trace');
  await check('What colour is the sky?', true); // this check no longer finds the question, so the old row is shown again
  const row = ((await call('GET', '/api/attempts?size=100')).rows as Row[]).find((r) => r.id === old.id);
  return { url: typeof url === 'string' ? url : undefined, row };
};

describe('KEEP: an older row that is shown again', () => {
  it.each([
    ['removal over the page', undefined, removeOn, false], ['upload over the page', undefined, uploadOn, false],
    ['upload over a removal', removeOn, uploadOn, false], ['upload with cleared call records', undefined, uploadOn, true],
  ] as const)('KEEP: an older row shown again takes the newer choice: %s', { meta: { guards: ['R321.27'], cases: [
    'KEEP: an older row that is shown again KEEP: an older row shown again takes the newer choice: removal over the page',
    'KEEP: an older row that is shown again KEEP: an older row shown again takes the newer choice: upload over the page',
    'KEEP: an older row that is shown again KEEP: an older row shown again takes the newer choice: upload over a removal',
    'KEEP: an older row that is shown again KEEP: an older row shown again takes the newer choice: upload with cleared call records',
  ] } }, async (_, before, change, clear) => {
    const { url, row } = await shownAgain(before, change, clear);
    expect(row).toBeDefined();
    expect(row?.photo).toEqual(url ? { url } : undefined);
  });
});

describe('KEEP and LINK: practice rows and similar questions', () => {
  it('LINK: a 练一练 row that 拍照读题 uses again gets the page, and other practice rows get none', { meta: { guards: ['R321.28'] } }, async () => {
    w = await openPhotoWorld([lesson, reply]);
    await call('POST', '/api/attempts', { attempts: ['Pick one:', 'Pick two:'].map((question) => attemptOf({ source: 'practice', subject: 'english', question, err: 'wrong' })) });
    await readAndReview();
    const rows = (await call('GET', '/api/attempts?size=100')).rows as Row[];
    expect(rows.map((r) => [r.question, r.source, r.photo?.url]).toSorted()).toEqual([['Pick one:', 'practice', pageUrl], ['Pick two:', 'practice', undefined]]);
  });

  it('KEEP: a removal never deletes an upload that may belong to another question', { meta: { guards: ['R321.29'] } }, async () => {
    const [left, both, right] = ['小明有5支铅笔，又买了3支，一共有几支铅笔？', '小明有5支铅笔，又买了3支，现在一共有几支铅笔呢？', '小明有5支铅笔，又买来3支，现在一共有几支笔呢？'];
    expect([sameQuestion(left, both), sameQuestion(right, both), sameQuestion(left, right)]).toEqual([true, true, false]);
    w = await openPhotoWorld([]);
    writeTrace(w.dataDir, `${hash}.jpg`, jpeg(16, 16));
    await later();
    await call('POST', '/api/attempts', { attempts: [left, right].map((question) => attemptOf({ worksheetId: hash.slice(0, 16), question })) });
    const url = await uploadOn(((await call('GET', '/api/attempts?size=100')).rows as Row[]).find((r) => r.question === left)!);
    await later();
    await call('POST', '/api/attempts', { attempts: [attemptOf({ worksheetId: hash.slice(0, 16), question: both })] });
    await removeOn(await first());
    expect(photoFiles(w.dataDir)).toContain(url.split('/').pop());
  });
});
