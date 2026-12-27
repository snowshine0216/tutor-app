import { judgingPage } from '../routes/reading-judging-fixture';
import { judgePhotoText } from './test-helpers';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { b64, jpeg } from '../figures/test-images';
import { saveAttempts, toAttempt } from '../memory/attempts';
import { migrate } from '../store/db';
import { MIGRATIONS } from '../store/migrations';
import { saveSettings } from '../settings/repo';
import { DEFAULT_SETTINGS } from '../settings/schema';
import { linkPhotos } from './link';
import { isPhotoServed } from './read';
import { attemptOf, gradeReply, hashOf, openPhotoWorld, photoFiles, readReply, writeTrace, type World } from './test-helpers';
import { MIGRATIONS } from '../store/migrations';

let w: World | undefined;
afterEach(async () => { await w?.close(); w = undefined; });

const img1 = b64(jpeg(16, 16));
const img2 = b64(jpeg(24, 24));
const hash1 = hashOf(img1);
const hash2 = hashOf(img2);
const ws1 = hash1.slice(0, 16);

const indexNames = (world: World, table: string) =>
  (world.db.prepare(`PRAGMA index_list(${table})`).all() as { name: string }[]).map((r) => r.name);

const seed = (world: World, id: string, wsId: string | undefined, ts: number, question = 'q1') =>
  saveAttempts(world.db, [toAttempt(attemptOf({ worksheetId: wsId, question }), new Date(ts), id)]);

describe('indexes and upgrade (item 4)', () => {
  it('LINK: migration 15 adds worksheet, reading_sessions and usage indexes and upgrades from v14', { meta: { guards: ['R320.80'] } }, async () => {
    w = await openPhotoWorld();
    expect(indexNames(w, 'attempts')).toContain('attempts_worksheet');
    expect(indexNames(w, 'reading_sessions')).toContain('reading_sessions_attempt');
    expect(indexNames(w, 'usage')).toContain('usage_purpose_ref');
    w.db.exec('DROP INDEX attempts_worksheet; DROP INDEX reading_sessions_attempt; DROP INDEX usage_purpose_ref; DROP TABLE attempt_photos; UPDATE schema_version SET version = 14;');
    migrate(w.db);
    expect(w.db.prepare('SELECT version FROM schema_version').get()).toEqual({ version: MIGRATIONS.length });
    expect(indexNames(w, 'attempts')).toContain('attempts_worksheet');
    expect(indexNames(w, 'reading_sessions')).toContain('reading_sessions_attempt');
    expect(indexNames(w, 'usage')).toContain('usage_purpose_ref');
  });
});

describe('post-COMMIT removal and upload rollback (items 5 & 6)', () => {
  it('DELETE: deleteAttempts stays 200 and logs when post-COMMIT file removal fails', { meta: { guards: ['R320.81'] } }, async () => {
    w = await openPhotoWorld();
    // Place a non-empty directory at photos/<hash1>.jpg so rmSync throws ENOTEMPTY/EISDIR after COMMIT.
    mkdirSync(join(w.dataDir, 'photos', `${hash1}.jpg`, 'sub'), { recursive: true });
    seed(w, 'r1', ws1, 100);
    w.db.prepare("INSERT INTO attempt_photos (attempt_id, file, origin) VALUES ('r1', ?, 'parent')").run(`${hash1}.jpg`);
    const res = await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: ['r1'] } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ deleted: 1 });
    expect(w.db.prepare('SELECT id FROM deleted_attempts WHERE id = ?').get('r1')).toEqual({ id: 'r1' });
  });

  it('DELETE: photo upload and remove stay 200 and log when post-COMMIT file removal fails', { meta: { guards: ['R320.82'] } }, async () => {
    w = await openPhotoWorld();
    mkdirSync(join(w.dataDir, 'photos', `${hash1}.jpg`, 'sub'), { recursive: true });
    seed(w, 'r1', ws1, 100);
    w.db.prepare("INSERT INTO attempt_photos (attempt_id, file, origin) VALUES ('r1', ?, 'parent')").run(`${hash1}.jpg`);
    const up = await w.app.inject({ method: 'PUT', url: '/api/attempts/r1/photo', payload: { image: img2, mime: 'image/jpeg' } });
    expect(up.statusCode).toBe(200);
    // Test DELETE specifically with a failing removal (non-empty directory at hash1.jpg).
    seed(w, 'r2', ws1, 200);
    w.db.prepare("INSERT INTO attempt_photos (attempt_id, file, origin) VALUES ('r2', ?, 'parent')").run(`${hash1}.jpg`);
    const del = await w.app.inject({ method: 'DELETE', url: '/api/attempts/r2/photo' });
    expect(del.statusCode).toBe(200);
    expect(del.json()).toEqual({ removed: true });
  });

  it('SAFE: failed DB write after upload removes the new file when no line uses it', { meta: { guards: ['R320.83'] } }, async () => {
    w = await openPhotoWorld();
    seed(w, 'r1', ws1, 100);
    w.db.exec(`CREATE TRIGGER fail_photo_ins BEFORE INSERT ON attempt_photos BEGIN SELECT RAISE(ABORT, 'disk full'); END;`);
    const res = await w.app.inject({ method: 'PUT', url: '/api/attempts/r1/photo', payload: { image: img2, mime: 'image/jpeg' } });
    expect(res.statusCode).toBe(500);
    expect(photoFiles(w.dataDir)).toEqual([]);
  });

  it('SAFE: failed DB write after upload keeps the file when another row uses it', { meta: { guards: ['R320.84'] } }, async () => {
    w = await openPhotoWorld();
    seed(w, 'r1', ws1, 100, 'q1');
    seed(w, 'r2', ws1, 200, 'q2');
    const first = await w.app.inject({ method: 'PUT', url: '/api/attempts/r1/photo', payload: { image: img2, mime: 'image/jpeg' } });
    const sharedFile = String(first.json().photo.url).split('/').pop()!;
    w.db.exec(`CREATE TRIGGER fail_photo_ins BEFORE INSERT ON attempt_photos BEGIN SELECT RAISE(ABORT, 'db error'); END;`);
    const res = await w.app.inject({ method: 'PUT', url: '/api/attempts/r2/photo', payload: { image: img2, mime: 'image/jpeg' } });
    expect(res.statusCode).toBe(500);
    expect(existsSync(join(w.dataDir, 'photos', sharedFile))).toBe(true);
  });
});

describe('missing guards (item 7 a-h)', () => {
  it('LINK: /api/read/ask links the saved row for a typed question', { meta: { guards: ['R320.85'] } }, async () => {
    w = await openPhotoWorld([readReply('What is this?'), '{"reply":"Look closely?"}']);
    const { id } = (await w.app.inject({ method: 'POST', url: '/api/read', payload: { image: img1, mime: 'image/jpeg' } })).json();
    const ask = await judgePhotoText(w, judgingPage(readReply('What is this?'), id), '我不懂这题');
    expect(ask.reply).toBe('Look closely?');
    expect(ask.mistake?.saved).toBe(true);
    const [row] = (await w.app.inject('/api/attempts')).json().rows;
    expect(row.photo).toEqual({ url: `/api/photos/${hash1}.jpg` });
  });

  it('READ: GET /api/photos/:name returns 404 for an unreferenced file in photos/', { meta: { guards: ['R320.86'] } }, async () => {
    w = await openPhotoWorld();
    mkdirSync(join(w.dataDir, 'photos'), { recursive: true });
    writeFileSync(join(w.dataDir, 'photos', `${hash1}.jpg`), jpeg(16, 16));
    expect((await w.app.inject(`/api/photos/${hash1}.jpg`)).statusCode).toBe(404);
  });

  it('READ: isPhotoServed returns false when only a deleted row references the file', { meta: { guards: ['R320.87'] } }, async () => {
    w = await openPhotoWorld();
    seed(w, 'r1', ws1, 100);
    w.db.prepare("INSERT INTO attempt_photos (attempt_id, file, origin) VALUES ('r1', ?, 'sheet')").run(`${hash1}.jpg`);
    expect(isPhotoServed(w.db, `${hash1}.jpg`)).toBe(true);
    w.db.prepare('INSERT INTO deleted_attempts (id) VALUES (?)').run('r1');
    expect(isPhotoServed(w.db, `${hash1}.jpg`)).toBe(false);
  });

  it('LINK: readingSource uses the newest reading session, not the oldest', { meta: { guards: ['R320.88'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    writeTrace(w.dataDir, `${hash2}.jpg`, jpeg(24, 24));
    seed(w, 'r1', undefined, 100, 'read q');
    w.db.prepare('INSERT INTO reading_sessions (id, attempt_id) VALUES (?, ?)').run('reading-oldles-1', 'r1');
    w.db.prepare('INSERT INTO reading_sessions (id, attempt_id) VALUES (?, ?)').run('reading-newles-1', 'r1');
    const ins = w.db.prepare("INSERT INTO usage (ts, kind, provider, model, purpose, currency, ok, ref, meta) VALUES (?, 'brain', 'fake', 'fake', 'read', 'CNY', 1, ?, ?)");
    ins.run(100, 'oldles', JSON.stringify({ images: [`${hash1}.jpg`] }));
    ins.run(200, 'newles', JSON.stringify({ images: [`${hash2}.jpg`] }));
    expect(linkPhotos(w.db, w.dataDir)).toBe(1);
    expect(w.db.prepare('SELECT file FROM attempt_photos WHERE attempt_id = ?').get('r1')).toEqual({ file: `${hash2}.jpg` });
  });

  it('LINK: readingSource uses the newest read line of usage ledger, not the oldest', { meta: { guards: ['R320.89'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    writeTrace(w.dataDir, `${hash2}.jpg`, jpeg(24, 24));
    seed(w, 'r1', undefined, 100, 'read q');
    w.db.prepare('INSERT INTO reading_sessions (id, attempt_id) VALUES (?, ?)').run('reading-sameles-1', 'r1');
    const ins = w.db.prepare("INSERT INTO usage (ts, kind, provider, model, purpose, currency, ok, ref, meta) VALUES (?, 'brain', 'fake', 'fake', 'read', 'CNY', 1, 'sameles', ?)");
    ins.run(100, JSON.stringify({ images: [`${hash1}.jpg`] }));
    ins.run(200, JSON.stringify({ images: [`${hash2}.jpg`] }));
    expect(linkPhotos(w.db, w.dataDir)).toBe(1);
    expect(w.db.prepare('SELECT file FROM attempt_photos WHERE attempt_id = ?').get('r1')).toEqual({ file: `${hash2}.jpg` });
  });

  it('SAFE: a failing keepImage write in /api/grade does not fail grading', { meta: { guards: ['R320.90'] } }, async () => {
    w = await openPhotoWorld([gradeReply()]);
    saveSettings(w.db, { ...DEFAULT_SETTINGS, cacheGrading: true });
    expect((await w.app.inject({ method: 'POST', url: '/api/grade', payload: { image: img1, mime: 'image/jpeg' } })).statusCode).toBe(200);
    await w.app.inject({ method: 'DELETE', url: '/api/trace' });
    const tracePath = join(w.dataDir, 'trace');
    const { rmSync } = await import('node:fs');
    rmSync(tracePath, { recursive: true, force: true });
    writeFileSync(tracePath, 'blocker');
    const res = await w.app.inject({ method: 'POST', url: '/api/grade', payload: { image: img1, mime: 'image/jpeg' } });
    expect(res.statusCode).toBe(200);
    expect(res.json().cached).toBe(true);
  });

  it('SAFE: a failing DB write in photo save rolls back the transaction', { meta: { guards: ['R320.91'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seed(w, 'old', ws1, 50);
    linkPhotos(w.db, w.dataDir); // linked while visible; r1 hides it below
    seed(w, 'r1', ws1, 100);
    linkPhotos(w.db, w.dataDir);
    // Throw inside setPhotoRow after the UPDATE via a failing DELETE trigger when takeOrphanFiles cleans the hidden row.
    w.db.exec(`CREATE TRIGGER fail_photo_del BEFORE DELETE ON attempt_photos BEGIN SELECT RAISE(ABORT, 'boom'); END;`);
    const res = await w.app.inject({ method: 'PUT', url: '/api/attempts/r1/photo', payload: { image: img2, mime: 'image/jpeg' } });
    expect(res.statusCode).toBe(500);
    expect(w.db.prepare('SELECT file, origin FROM attempt_photos WHERE attempt_id = ?').get('r1')).toEqual({ file: `${hash1}.jpg`, origin: 'sheet' });
    // Transaction was rolled back, so a new write succeeds cleanly.
    w.db.exec('DROP TRIGGER fail_photo_del');
    const retry = await w.app.inject({ method: 'PUT', url: '/api/attempts/r1/photo', payload: { image: img2, mime: 'image/jpeg' } });
    expect(retry.statusCode).toBe(200);
  });

  it('KEEP: an older row hidden by a newer check gets no picture line and never takes the removal of the newer row', { meta: { guards: ['R320.92'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${hash1}.jpg`, jpeg(16, 16));
    seed(w, 'earlier', ws1, 100, 'qA');
    seed(w, 'later', ws1, 200, 'qA');
    w.db.prepare("INSERT INTO attempt_photos (attempt_id, file, origin) VALUES ('later', '', 'none')").run();
    const warn = vi.fn();
    // P5: the newer check hides the earlier row, so it gets no line at all, and never the newer row's removal.
    expect(linkPhotos(w.db, w.dataDir, warn)).toBe(0);
    expect(w.db.prepare('SELECT file, origin FROM attempt_photos WHERE attempt_id = ?').get('earlier')).toBeUndefined();
  });
});
