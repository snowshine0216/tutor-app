// T127: the parent's picture choice belongs to the photo and the question, on 拍照读题 as on 检查 (P4).
import { afterEach, describe, expect, it } from 'vitest';
import { b64, jpeg } from '../figures/test-images';
import { attemptOf, hashOf, openPhotoWorld, type World } from './test-helpers';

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
const readAnd = async (...said: string[]) => {
  await later();
  const { id } = await call('POST', '/api/read', { image: page, mime: 'image/jpeg' });
  await said.reduce<Promise<unknown>>((done, question) => done.then(() => call('POST', '/api/read/ask', { id, n: 1, question })), Promise.resolve());
  return first();
};
const helpThenRight = ["I don't understand", 'yes'];
const removeOn = (row: Row) => call('DELETE', `/api/attempts/${row.id}/photo`);
const uploadOn = async (row: Row) => (await call('PUT', `/api/attempts/${row.id}/photo`, { image: own, mime: 'image/jpeg' })).photo.url as string;
const open = async () => { w = await openPhotoWorld([lesson, reply, reply, lesson, reply, reply]); };

describe('KEEP: a second reading of the same photo', () => {
  it('KEEP: a removal on a row the app marked right survives a new mistake on the same photo', { meta: { guards: ['R321.19'] } }, async () => {
    await open();
    const row = await readAnd(...helpThenRight);
    expect(row).toMatchObject({ right: true, photo: { url: pageUrl } });
    await removeOn(row);
    const next = await readAnd('no');
    expect(next.id).not.toBe(row.id);
    expect(next.photo).toBeUndefined();
  });

  it('KEEP: an upload on a row the app marked right survives a new mistake on the same photo', { meta: { guards: ['R321.20'] } }, async () => {
    await open();
    const row = await readAnd(...helpThenRight);
    const url = await uploadOn(row);
    const next = await readAnd('no');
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
    const row = await readAnd('no');
    await removeOn(row);
    await call('PATCH', `/api/attempts/${row.id}`, { ...row, ...change });
    const next = await readAnd('no');
    expect(next.id).not.toBe(row.id);
    expect(next.photo).toBeUndefined();
  });

  it('KEEP: a removal survives clearing the call records and a restart before the second reading', { meta: { guards: ['R321.22'] } }, async () => {
    await open();
    await removeOn(await readAnd(...helpThenRight));
    await call('DELETE', '/api/trace');
    const dir = w!.dataDir;
    await w!.close();
    w = await openPhotoWorld([lesson, reply], dir);
    const next = await readAnd('no');
    expect(next).toMatchObject({ right: false });
    expect(next.photo).toBeUndefined();
  });
});

describe('KEEP: the same photo in 拍照读题 and 检查', () => {
  it('KEEP: a removal on a 拍照读题 row survives checking the same photo in 检查', { meta: { guards: ['R321.23'] } }, async () => {
    await open();
    const row = await readAnd('no');
    await removeOn(row);
    await later();
    await call('POST', '/api/attempts', { attempts: [attemptOf({ subject: 'english', worksheetId: hash.slice(0, 16), question: 'Pick one:' })] });
    expect((await first()).id).not.toBe(row.id);
    expect((await first()).photo).toBeUndefined();
  });

  it('LINK: another question on the same photo still gets the page', { meta: { guards: ['R321.24'] } }, async () => {
    await open();
    await removeOn(await readAnd('no'));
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
    const old = await readAnd('no');
    const shown = await checked(true);
    expect(shown.id).not.toBe(old.id);
    const url = await change(shown);
    const next = await readAnd('no');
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
    await call('POST', '/api/read/ask', { id, n: 1, question: 'no' });
    expect(await first()).toMatchObject({ id: old.id, photo: { url: `/api/photos/${hashOf(page2)}.jpg` } });
  });
});
