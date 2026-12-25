import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { b64, jpeg } from '../figures/test-images';
import { saveAttempts, toAttempt } from '../memory/attempts';
import { attemptOf, hashOf, openPhotoWorld, photoFiles, writeTrace, type World } from './test-helpers';

let w: World | undefined;
afterEach(async () => { await w?.close(); w = undefined; });

const img1 = b64(jpeg(16, 16));
const img2 = b64(jpeg(24, 24));
const hash1 = hashOf(img1);
const ws1 = hash1.slice(0, 16);

const seedAttempt = async (world: World, id: string, wsId: string, ts: number, question = '8 + 5 =') => {
  saveAttempts(world.db, [toAttempt(attemptOf({ worksheetId: wsId, question }), new Date(ts), id)]);
  const { linkPhotos } = await import('./link');
  linkPhotos(world.db, world.dataDir);
};

describe('keep, delete and read rules', () => {
  it('KEEP: parent upload survives a save, a second check and a restart', { meta: { guards: ['R320.12'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    await seedAttempt(w, 'a1', ws1, 100);
    const up = await w.app.inject({ method: 'PUT', url: '/api/attempts/a1/photo', payload: { image: img2, mime: 'image/jpeg' } });
    expect(up.statusCode).toBe(200);
    const url = up.json().photo.url as string;
    const file = url.split('/').pop()!;
    await w.app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [attemptOf({ worksheetId: ws1, question: 'other' })] } });
    const dir = w.dataDir;
    await w.close();
    w = await openPhotoWorld([], dir);
    expect(w.db.prepare('SELECT origin, file FROM attempt_photos WHERE attempt_id=?').get('a1')).toEqual({ origin: 'parent', file });
    expect((await w.app.inject(url)).statusCode).toBe(200);
  });

  it('KEEP: parent removal (none) survives a save, a second check and a restart', { meta: { guards: ['R320.13'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    await seedAttempt(w, 'a1', ws1, 100);
    const del = await w.app.inject({ method: 'DELETE', url: '/api/attempts/a1/photo' });
    expect(del.json()).toEqual({ removed: true });
    await w.app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [attemptOf({ worksheetId: ws1, question: 'other' })] } });
    const dir = w.dataDir;
    await w.close();
    w = await openPhotoWorld([], dir);
    expect(w.db.prepare('SELECT origin, file FROM attempt_photos WHERE attempt_id=?').get('a1')).toEqual({ origin: 'none', file: '' });
    // Also verify deleting a row with no photo line yet records origin='none'.
    saveAttempts(w.db, [toAttempt(attemptOf({ worksheetId: ws1, question: 'no-line' }), new Date(300), 'a2')]);
    expect((await w.app.inject({ method: 'DELETE', url: '/api/attempts/a2/photo' })).json()).toEqual({ removed: true });
    expect(w.db.prepare('SELECT origin, file FROM attempt_photos WHERE attempt_id=?').get('a2')).toEqual({ origin: 'none', file: '' });
  });

  it('KEEP: DELETE /api/trace leaves every linked picture served', { meta: { guards: ['R320.14'] } }, async () => {
    w = await openPhotoWorld();
    await w.app.inject({ method: 'POST', url: '/api/grade', payload: { image: img1, mime: 'image/jpeg' } });
    await w.app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [attemptOf({ worksheetId: ws1 })] } });
    const [row] = (await w.app.inject('/api/attempts')).json().rows;
    expect((await w.app.inject({ method: 'DELETE', url: '/api/trace' })).statusCode).toBe(200);
    const served = await w.app.inject(row.photo.url);
    expect(served.statusCode).toBe(200);
    expect(served.headers['content-type']).toBe('image/jpeg');
  });

  it('DELETE: two rows share a file; deleting one keeps it, deleting the second removes it', { meta: { guards: ['R320.15'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    await seedAttempt(w, 'r1', ws1, 100, 'q1');
    await seedAttempt(w, 'r2', ws1, 100, 'q2');
    const url = `/api/photos/${hash1}.jpg`;
    await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: ['r1'] } });
    expect((await w.app.inject(url)).statusCode).toBe(200);
    expect(photoFiles(w.dataDir)).toEqual([`${hash1}.jpg`]);
    await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: ['r2'] } });
    expect((await w.app.inject(url)).statusCode).toBe(404);
    expect(photoFiles(w.dataDir)).toEqual([]);
  });

  it('DELETE: an older hidden check of the same sheet does not keep the file', { meta: { guards: ['R320.16'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    await seedAttempt(w, 'old', ws1, 100, 'q1');
    await seedAttempt(w, 'new', ws1, 200, 'q1');
    await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: ['new'] } });
    expect(photoFiles(w.dataDir)).toEqual([]);
    expect((await w.app.inject(`/api/photos/${hash1}.jpg`)).statusCode).toBe(404);
  });

  it('DELETE: 换一张 and 移除图片 remove the old file when no visible row uses it', { meta: { guards: ['R320.17'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    await seedAttempt(w, 'old', ws1, 100, 'q1');
    await seedAttempt(w, 'new', ws1, 200, 'q1');
    const up = await w.app.inject({ method: 'PUT', url: '/api/attempts/new/photo', payload: { image: img2, mime: 'image/jpeg' } });
    expect(existsSync(join(w.dataDir, 'photos', `${hash1}.jpg`))).toBe(false);
    const newName = String(up.json().photo.url).split('/').pop()!;
    expect(existsSync(join(w.dataDir, 'photos', newName))).toBe(true);
    await w.app.inject({ method: 'DELETE', url: '/api/attempts/new/photo' });
    expect(photoFiles(w.dataDir)).toEqual([]);
  });

  it('DELETE: a visible row using the file as parent keeps it, and missing file is no error', { meta: { guards: ['R320.18'] } }, async () => {
    w = await openPhotoWorld();
    saveAttempts(w.db, [toAttempt(attemptOf({ question: 'q1' }), new Date(100), 'r1'), toAttempt(attemptOf({ question: 'q2' }), new Date(200), 'r2')]);
    const u1 = await w.app.inject({ method: 'PUT', url: '/api/attempts/r1/photo', payload: { image: img2, mime: 'image/jpeg' } });
    const u2 = await w.app.inject({ method: 'PUT', url: '/api/attempts/r2/photo', payload: { image: img2, mime: 'image/jpeg' } });
    const name = String(u1.json().photo.url).split('/').pop()!;
    expect(u2.json().photo.url).toBe(u1.json().photo.url);
    await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: ['r1'] } });
    expect(existsSync(join(w.dataDir, 'photos', name))).toBe(true);
    rmSync(join(w.dataDir, 'photos', name));
    const res = await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: ['r2'] } });
    expect(res.statusCode).toBe(200);
  });

  it('READ: GET /api/attempts and GET /api/photos/:name write nothing, even with a missing file', { meta: { guards: ['R320.19'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    await seedAttempt(w, 'a1', ws1, 100);
    rmSync(join(w.dataDir, 'photos', `${hash1}.jpg`));
    const snap = () => JSON.stringify({
      attempts: w!.db.prepare('SELECT * FROM attempts ORDER BY id').all(),
      photos: w!.db.prepare('SELECT * FROM attempt_photos ORDER BY attempt_id').all(),
      files: readdirSync(join(w!.dataDir, 'photos')),
    });
    const before = snap();
    expect((await w.app.inject('/api/attempts')).statusCode).toBe(200);
    expect((await w.app.inject(`/api/photos/${hash1}.jpg`)).statusCode).toBe(404);
    expect(snap()).toBe(before);
  });

  it('READ: 404 for a deleted row file, a removed file, and bad names', { meta: { guards: ['R320.20'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    await seedAttempt(w, 'a1', ws1, 100);
    await w.app.inject({ method: 'DELETE', url: '/api/attempts/a1/photo' });
    const bad = [`${hash1}.jpg`, `${hash1.toUpperCase()}.jpg`, `${hash1}.gif`, '..%2F..%2F.env', 'short.jpg'];
    for (const name of bad) {
      expect((await w.app.inject(`/api/photos/${name}`)).statusCode).toBe(404);
    }
  });
});
