import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { b64, jpeg } from '../figures/test-images';
import { saveAttempts, toAttempt } from '../memory/attempts';
import { linkPhotos } from './link';
import { attemptOf, hashOf, openPhotoWorld, photoFiles, writeTrace, type World } from './test-helpers';

let w: World | undefined;
afterEach(async () => { await w?.close(); w = undefined; });

const img1 = b64(jpeg(16, 16));
const img2 = b64(jpeg(24, 24));
const img3 = b64(jpeg(32, 32));
const hash1 = hashOf(img1);
const hash2 = hashOf(img2);
const ws1 = hash1.slice(0, 16);
const ws2 = hash2.slice(0, 16);

const seedSheet = (world: World, id: string, wsId: string, ts: number, question: string) => {
  saveAttempts(world.db, [toAttempt(attemptOf({ worksheetId: wsId, question }), new Date(ts), id)]);
};

const photoOf = (world: World, id: string) =>
  world.db.prepare('SELECT file, origin FROM attempt_photos WHERE attempt_id = ?').get(id) as { file: string; origin: string } | undefined;

it('SAFE: uncached grading reaches the provider when the trace photo write fails', { meta: { guards: ['R323.7'] } }, async () => {
  w = await openPhotoWorld();
  writeFileSync(join(w.dataDir, 'trace'), 'blocker');
  const warn = vi.spyOn(w.app.log, 'warn');
  const res = await w.app.inject({ method: 'POST', url: '/api/grade', payload: { image: img1 } });
  const warnings = warn.mock.calls;
  warn.mockRestore();
  expect(res.statusCode).toBe(200);
  expect(res.json()).toMatchObject({ cached: false });
  expect(w.provider.calls).toMatchObject([{ images: [{ base64: img1 }] }]);
  expect(warnings).toEqual([[{ err: expect.any(String) }, 'keep photo failed']]);
  const trace = await w.app.inject('/api/trace');
  expect(trace.json().rows).toMatchObject([{ purpose: 'grade', ok: true, imageCount: 0 }]);
});

describe('link fault isolation (E.1)', () => {
  it('SAFE: a directory with a valid trace photo name fails one row without stopping another, logging once', { meta: { guards: ['R320.30'] } }, async () => {
    w = await openPhotoWorld();
    mkdirSync(join(w.dataDir, 'trace', `${hash1}.jpg`), { recursive: true });
    writeTrace(w.dataDir, `${hash2}.jpg`, jpeg(24, 24));
    seedSheet(w, 'good', ws2, 100, 'q-good');
    seedSheet(w, 'bad', ws1, 200, 'q-bad');
    const warn = vi.fn();
    expect(linkPhotos(w.db, w.dataDir, warn)).toBe(1);
    expect(photoOf(w, 'bad')).toBeUndefined();
    expect(photoOf(w, 'good')).toEqual({ file: `${hash2}.jpg`, origin: 'sheet' });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('SAFE: an unreadable file failure logs once per failing row and links the remaining rows', { meta: { guards: ['R320.31'] } }, async () => {
    w = await openPhotoWorld();
    mkdirSync(join(w.dataDir, 'trace', `${hash1}.jpg`), { recursive: true });
    writeTrace(w.dataDir, `${hash2}.jpg`, jpeg(24, 24));
    seedSheet(w, 'bad-1', ws1, 300, 'q1');
    seedSheet(w, 'bad-2', ws1, 300, 'q2');
    seedSheet(w, 'good-1', ws2, 100, 'q3');
    const warn = vi.fn();
    expect(linkPhotos(w.db, w.dataDir, warn)).toBe(1);
    expect(photoOf(w, 'good-1')).toEqual({ file: `${hash2}.jpg`, origin: 'sheet' });
    expect(photoOf(w, 'bad-1')).toBeUndefined();
    expect(photoOf(w, 'bad-2')).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
  });
});

describe('re-check carry-over (P4 / E.2)', () => {
  it('KEEP: second check carries over parent photo for matching row and gives other rows the sheet page', { meta: { guards: ['R320.32'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seedSheet(w, 'old-a', ws1, 100, 'qA');
    seedSheet(w, 'old-b', ws1, 100, 'qB');
    linkPhotos(w.db, w.dataDir);
    const up = await w.app.inject({ method: 'PUT', url: '/api/attempts/old-a/photo', payload: { image: img3, mime: 'image/jpeg' } });
    const parentFile = String(up.json().photo.url).split('/').pop()!;
    seedSheet(w, 'new-a', ws1, 200, 'qA');
    seedSheet(w, 'new-b', ws1, 200, 'qB');
    linkPhotos(w.db, w.dataDir);
    expect(photoOf(w, 'new-a')).toEqual({ file: parentFile, origin: 'parent' });
    expect(photoOf(w, 'new-b')).toEqual({ file: `${hash1}.jpg`, origin: 'sheet' });
  });

  it('KEEP: second check matches attempt_originals.question after the earlier row text was edited', { meta: { guards: ['R320.33'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seedSheet(w, 'old-a', ws1, 100, 'orig-q');
    linkPhotos(w.db, w.dataDir);
    const up = await w.app.inject({ method: 'PUT', url: '/api/attempts/old-a/photo', payload: { image: img3, mime: 'image/jpeg' } });
    const parentFile = String(up.json().photo.url).split('/').pop()!;
    await w.app.inject({ method: 'PATCH', url: '/api/attempts/old-a', payload: attemptOf({ question: 'edited-q' }) });
    seedSheet(w, 'new-orig', ws1, 200, 'orig-q');
    seedSheet(w, 'new-edited', ws1, 200, 'edited-q');
    linkPhotos(w.db, w.dataDir);
    expect(photoOf(w, 'new-orig')).toEqual({ file: parentFile, origin: 'parent' });
    expect(photoOf(w, 'new-edited')).toEqual({ file: `${hash1}.jpg`, origin: 'sheet' });
  });

  it('KEEP: second check carries over removal (none) and keeps the sheet photo on other rows', { meta: { guards: ['R320.34'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seedSheet(w, 'old-a', ws1, 100, 'qA');
    seedSheet(w, 'old-b', ws1, 100, 'qB');
    linkPhotos(w.db, w.dataDir);
    await w.app.inject({ method: 'DELETE', url: '/api/attempts/old-a/photo' });
    seedSheet(w, 'new-a', ws1, 200, 'qA');
    seedSheet(w, 'new-b', ws1, 200, 'qB');
    linkPhotos(w.db, w.dataDir);
    expect(photoOf(w, 'new-a')).toEqual({ file: '', origin: 'none' });
    expect(photoOf(w, 'new-b')).toEqual({ file: `${hash1}.jpg`, origin: 'sheet' });
  });

  it('KEEP: a deleted earlier row is not carried over; the new row gets the sheet page', { meta: { guards: ['R320.35'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seedSheet(w, 'old-a', ws1, 100, 'qA');
    linkPhotos(w.db, w.dataDir);
    await w.app.inject({ method: 'DELETE', url: '/api/attempts/old-a/photo' });
    await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: ['old-a'] } });
    seedSheet(w, 'new-a', ws1, 200, 'qA');
    linkPhotos(w.db, w.dataDir);
    expect(photoOf(w, 'new-a')).toEqual({ file: `${hash1}.jpg`, origin: 'sheet' });
  });

  it('DELETE: carried-over parent file survives while the new row is visible and goes when deleted', { meta: { guards: ['R320.36'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seedSheet(w, 'old-a', ws1, 100, 'qA');
    linkPhotos(w.db, w.dataDir);
    const up = await w.app.inject({ method: 'PUT', url: '/api/attempts/old-a/photo', payload: { image: img3, mime: 'image/jpeg' } });
    const parentFile = String(up.json().photo.url).split('/').pop()!;
    seedSheet(w, 'new-a', ws1, 200, 'qA');
    linkPhotos(w.db, w.dataDir);
    await w.app.inject({ method: 'DELETE', url: '/api/attempts/old-a/photo' });
    expect(existsSync(join(w.dataDir, 'photos', parentFile))).toBe(true);
    expect((await w.app.inject(`/api/photos/${parentFile}`)).statusCode).toBe(200);
    await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: ['new-a'] } });
    expect(existsSync(join(w.dataDir, 'photos', parentFile))).toBe(false);
    expect((await w.app.inject(`/api/photos/${parentFile}`)).statusCode).toBe(404);
  });

  it('KEEP: carry-over takes from the newest earlier not-deleted row (parent then none gives none)', { meta: { guards: ['R320.37'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seedSheet(w, 'r1', ws1, 100, 'qA');
    linkPhotos(w.db, w.dataDir);
    await w.app.inject({ method: 'PUT', url: '/api/attempts/r1/photo', payload: { image: img3, mime: 'image/jpeg' } });
    seedSheet(w, 'r2', ws1, 200, 'qA');
    linkPhotos(w.db, w.dataDir);
    await w.app.inject({ method: 'DELETE', url: '/api/attempts/r2/photo' });
    seedSheet(w, 'r3', ws1, 300, 'qA');
    linkPhotos(w.db, w.dataDir);
    expect(photoOf(w, 'r3')).toEqual({ file: '', origin: 'none' });
  });

  it('KEEP: carry-over still runs when the trace folder is empty', { meta: { guards: ['R320.38'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seedSheet(w, 'r1', ws1, 100, 'qA');
    linkPhotos(w.db, w.dataDir);
    const up = await w.app.inject({ method: 'PUT', url: '/api/attempts/r1/photo', payload: { image: img3, mime: 'image/jpeg' } });
    const parentFile = String(up.json().photo.url).split('/').pop()!;
    rmSync(join(w.dataDir, 'trace'), { recursive: true, force: true });
    seedSheet(w, 'r2', ws1, 200, 'qA');
    expect(linkPhotos(w.db, w.dataDir)).toBe(1);
    expect(photoOf(w, 'r2')).toEqual({ file: parentFile, origin: 'parent' });
    expect(photoFiles(w.dataDir)).toEqual([parentFile]);
  });
});

describe('photo route caching (E.3)', () => {
  it('READ: GET /api/photos/:name sends cache-control private, max-age=86400', { meta: { guards: ['R320.39'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seedSheet(w, 'a1', ws1, 100, 'q1');
    linkPhotos(w.db, w.dataDir);
    const res = await w.app.inject(`/api/photos/${hash1}.jpg`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('private, max-age=86400');
  });
});
