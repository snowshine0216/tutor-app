import { afterEach, describe, expect, it } from 'vitest';
import { b64, jpeg } from '../figures/test-images';
import { attemptOf, gradeReply, hashOf, openPhotoWorld, photoFiles, readReply, type World } from './test-helpers';

let w: World | undefined;
afterEach(async () => { await w?.close(); w = undefined; });

const img1 = b64(jpeg(16, 16));
const hash1 = hashOf(img1);
const ws1 = hash1.slice(0, 16);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const lineOf = (world: World, id: string) =>
  world.db.prepare('SELECT file, origin FROM attempt_photos WHERE attempt_id = ?').get(id) as { file: string; origin: string } | undefined;

const restart = async (world: World): Promise<World> => {
  const dir = world.dataDir;
  await world.close();
  return openPhotoWorld([gradeReply()], dir);
};

const checkAndSave = async (world: World, question: string) => {
  await sleep(5);
  await world.app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [attemptOf({ worksheetId: ws1, question })] } });
  const rows = (await world.app.inject('/api/attempts?size=50')).json().rows as { id: string; question: string; photo?: { url: string } }[];
  return rows.find((r) => r.question === question)!;
};

const assertGoneAfterSaveAndRestart = async (world: World, url: string): Promise<World> => {
  expect((await world.app.inject(url)).statusCode).toBe(404);
  expect(photoFiles(world.dataDir)).toEqual([]);
  await world.app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [attemptOf({ source: 'practice', question: 'unrelated' })] } });
  expect((await world.app.inject(url)).statusCode).toBe(404);
  expect(photoFiles(world.dataDir)).toEqual([]);
  const next = await restart(world);
  expect((await next.app.inject(url)).statusCode).toBe(404);
  expect(photoFiles(next.dataDir)).toEqual([]);
  return next;
};

describe('A: deleted/removed photos stay gone (hidden rows not auto-linked)', () => {
  it('DELETE: deleted sheet photo stays 404 and absent from photos/ after unrelated save and restart', { meta: { guards: ['R320.95'] } }, async () => {
    w = await openPhotoWorld([gradeReply()]);
    await w.app.inject({ method: 'POST', url: '/api/grade', payload: { image: img1, mime: 'image/jpeg' } });
    await checkAndSave(w, 'q1');
    const r2 = await checkAndSave(w, 'q1');
    const url = r2.photo!.url;
    await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: [r2.id] } });
    w = await assertGoneAfterSaveAndRestart(w, url);
  });

  it('DELETE: removed sheet photo stays 404 and absent from photos/ after unrelated save and restart', { meta: { guards: ['R320.96'] } }, async () => {
    w = await openPhotoWorld([gradeReply()]);
    await w.app.inject({ method: 'POST', url: '/api/grade', payload: { image: img1, mime: 'image/jpeg' } });
    await checkAndSave(w, 'q1');
    const r2 = await checkAndSave(w, 'q1');
    const url = r2.photo!.url;
    await w.app.inject({ method: 'DELETE', url: `/api/attempts/${r2.id}/photo` });
    w = await assertGoneAfterSaveAndRestart(w, url);
  });

const hideReadRowAndDropFile = async (world: World) => {
  const { id: lessonId } = (await world.app.inject({ method: 'POST', url: '/api/read', payload: { image: img1, mime: 'image/jpeg' } })).json();
  await world.app.inject({ method: 'POST', url: '/api/read/review', payload: { id: lessonId, n: 1 } });
  const [readRow] = (await world.app.inject('/api/attempts?size=10')).json().rows as { id: string }[];
  await sleep(10);
  await world.app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [
    attemptOf({ subject: 'english', question: 'Which apple?', worksheetId: ws1 }),
    attemptOf({ subject: 'english', question: 'Other q', worksheetId: ws1 }),
  ] } });
  const rows = (await world.app.inject('/api/attempts?size=10')).json().rows as { id: string; question: string }[];
  await world.app.inject({ method: 'DELETE', url: `/api/attempts/${rows.find((r) => r.question === 'Which apple?')!.id}/photo` });
  await world.app.inject({ method: 'DELETE', url: `/api/attempts/${rows.find((r) => r.question === 'Other q')!.id}/photo` });
  return readRow.id;
};

  it('LINK: hidden older row gets its sheet page once a newer check stops hiding it', { meta: { guards: ['R320.97'] } }, async () => {
    w = await openPhotoWorld([readReply('Which apple?')]);
    const readId = await hideReadRowAndDropFile(w);
    expect(photoFiles(w.dataDir)).toEqual([]);
    expect(lineOf(w, readId)).toBeUndefined();
    await w.app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [attemptOf({ source: 'practice', question: 'unrelated' })] } });
    expect(lineOf(w, readId)).toBeUndefined();
    expect(photoFiles(w.dataDir)).toEqual([]);
    // The parent deletes the newer row too: its removal no longer counts for the question (P4).
    const newer = (await w.app.inject('/api/attempts?size=10')).json().rows.find((r: { question: string }) => r.question === 'Which apple?');
    await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: [newer.id] } });
    await sleep(10);
    await w.app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [attemptOf({ subject: 'english', question: 'Third q', worksheetId: ws1 })] } });
    expect(lineOf(w, readId)).toEqual({ file: `${hash1}.jpg`, origin: 'sheet' });
    expect((await w.app.inject(`/api/photos/${hash1}.jpg`)).statusCode).toBe(200);
  });
});
