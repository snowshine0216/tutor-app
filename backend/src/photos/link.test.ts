import { collectJudgingRelay, judgingPage } from '../routes/reading-judging-fixture';
import { join } from 'node:path';
import { resolveProfile } from '@tutor/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { b64, jpeg } from '../figures/test-images';
import { saveAttempts, toAttempt } from '../memory/attempts';
import { migrate } from '../store/db';
import { MIGRATIONS } from '../store/migrations';
import { OFF } from '../figures/feature';
import { DEFAULT_SETTINGS } from '../settings/schema';
import { saveSettings } from '../settings/repo';
import { voiceTools } from '../routes/voice';
import { attemptOf, gradeReply, hashOf, openPhotoWorld, photoFiles, readReply, writeTrace, type World } from './test-helpers';

const traceCalls = vi.hoisted(() => ({ count: 0 }));
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    readdirSync: ((...args: Parameters<typeof actual.readdirSync>) => {
      if (String(args[0]).endsWith('/trace')) traceCalls.count += 1;
      return actual.readdirSync(...args);
    }) as typeof actual.readdirSync,
  };
});

let w: World | undefined;
afterEach(async () => { await w?.close(); w = undefined; });

const imgB64 = b64(jpeg(16, 16));
const imgHash = hashOf(imgB64);
const wsId = imgHash.slice(0, 16);
const twoChoices = JSON.stringify({ subject: 'english', points: [], questions: [
  { n: 1, sentence: 'Pick one:', options: ['yes', 'no'], kind: 'choose', answer: 'yes', meaning: '选一个', prompt: '选哪个？' },
  { n: 2, sentence: 'Pick two:', options: ['up', 'down'], kind: 'choose', answer: 'up', meaning: '选一个', prompt: '选哪个？' },
] });

describe('photo linking', () => {
  it('LINK: creates attempt_photos table and file index idempotently across downgrade', { meta: { guards: ['R320.1'] } }, async () => {
    w = await openPhotoWorld();
    const cols = w.db.prepare('PRAGMA table_info(attempt_photos)').all().map((c) => c.name);
    const idxs = w.db.prepare('PRAGMA index_list(attempt_photos)').all().map((i) => i.name);
    expect(cols).toEqual(['attempt_id', 'file', 'origin']);
    expect(idxs.some((n) => String(n).includes('file'))).toBe(true);
    w.db.exec('UPDATE schema_version SET version = 14');
    migrate(w.db);
    expect(w.db.prepare('SELECT version FROM schema_version').get()).toEqual({ version: MIGRATIONS.length });
  });

  it('LINK: links a 检查 row saved through POST /api/attempts', { meta: { guards: ['R320.2'] } }, async () => {
    w = await openPhotoWorld([gradeReply()]);
    const graded = (await w.app.inject({ method: 'POST', url: '/api/grade', payload: { image: imgB64, mime: 'image/jpeg' } })).json();
    await w.app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [attemptOf({ worksheetId: graded.worksheetId })] } });
    const [row] = (await w.app.inject('/api/attempts')).json().rows;
    expect(row.photo).toEqual({ url: `/api/photos/${imgHash}.jpg` });
    expect(photoFiles(w.dataDir)).toEqual([`${imgHash}.jpg`]);
  });

  it('LINK: links a voice homework row saved through voiceTools', { meta: { guards: ['R320.3'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${imgHash}.jpg`, jpeg(16, 16));
    const tools = voiceTools({ db: w.db, config: { dataDir: w.dataDir } as never, figures: OFF } as never, DEFAULT_SETTINGS, resolveProfile());
    tools.save!([attemptOf({ worksheetId: wsId })]);
    const [row] = (await w.app.inject('/api/attempts')).json().rows;
    expect(row.photo).toEqual({ url: `/api/photos/${imgHash}.jpg` });
  });

  it('LINK: links a 拍照读题 row saved from review and ask', { meta: { guards: ['R320.4'] } }, async () => {
    w = await openPhotoWorld([readReply(), '{"reply":"Think again?"}']);
    const { id } = (await w.app.inject({ method: 'POST', url: '/api/read', payload: { image: imgB64, mime: 'image/jpeg' } })).json();
    expect((await w.app.inject({ method: 'POST', url: '/api/read/review', payload: { id, n: 1 } })).statusCode).toBe(200);
    const [row] = (await w.app.inject('/api/attempts')).json().rows;
    expect(row.photo).toEqual({ url: `/api/photos/${imgHash}.jpg` });
  });

  it('LINK: links a 拍照读题 row whose mistake reuses an older unlinked row', { meta: { guards: ['R320.5'] } }, async () => {
    w = await openPhotoWorld([readReply('What is 1 + 1?'), '{"reply":"Try?"}']);
    saveAttempts(w.db, [toAttempt(attemptOf({ subject: 'english', skill: '拍照读题', question: 'What is 1 + 1?' }), new Date('2026-12-01'), 'old-read')]);
    const { id } = (await w.app.inject({ method: 'POST', url: '/api/read', payload: { image: imgB64, mime: 'image/jpeg' } })).json();
    expect((await w.app.inject({ method: 'POST', url: '/api/read/review', payload: { id, n: 1 } })).statusCode).toBe(200);
    const [row] = (await w.app.inject('/api/attempts')).json().rows;
    expect(row.id).toBe('old-read');
    expect(row.photo).toEqual({ url: `/api/photos/${imgHash}.jpg` });
  });

  it('LINK: links older unlinked rows at server start', { meta: { guards: ['R320.6'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${imgHash}.jpg`, jpeg(16, 16));
    saveAttempts(w.db, [toAttempt(attemptOf({ worksheetId: wsId }), new Date('2026-12-01'), 'pre-t127')]);
    const dir = w.dataDir;
    await w.close();
    w = await openPhotoWorld([], dir);
    const [row] = (await w.app.inject('/api/attempts')).json().rows;
    expect(row.photo).toEqual({ url: `/api/photos/${imgHash}.jpg` });
  });

  it('LINK: ignores worksheet_id that is not 16 lower-case hex, has no file, or has ../ or %', { meta: { guards: ['R320.7'] } }, async () => {
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${imgHash}.jpg`, jpeg(16, 16));
    const bad = ['short', imgHash.toUpperCase().slice(0, 16), '0000000000000000', `../${wsId.slice(3)}`, `${wsId.slice(0, 14)}%2`];
    await w.app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: bad.map((worksheetId, i) => attemptOf({ worksheetId, question: `q${i}` })) } });
    const rows = (await w.app.inject('/api/attempts')).json().rows as Array<Record<string, unknown>>;
    expect(rows.every((r) => !('photo' in r))).toBe(true);
    expect(photoFiles(w.dataDir)).toEqual([]);
  });

  it('LINK: a cached grade after trace was cleared still gives a photo', { meta: { guards: ['R320.8'] } }, async () => {
    w = await openPhotoWorld([gradeReply()]);
    saveSettings(w.db, { ...DEFAULT_SETTINGS, cacheGrading: true });
    const first = (await w.app.inject({ method: 'POST', url: '/api/grade', payload: { image: imgB64, mime: 'image/jpeg' } })).json();
    await w.app.inject({ method: 'DELETE', url: '/api/trace' });
    const second = (await w.app.inject({ method: 'POST', url: '/api/grade', payload: { image: imgB64, mime: 'image/jpeg' } })).json();
    expect([first.cached, second.cached]).toEqual([false, true]);
    await w.app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [attemptOf({ worksheetId: second.worksheetId })] } });
    const [row] = (await w.app.inject('/api/attempts')).json().rows;
    expect(row.photo).toEqual({ url: `/api/photos/${imgHash}.jpg` });
  });

  it('LINK: voice reading callbacks (onAnswer and onHelp) link the saved row', { meta: { guards: ['R320.9'] } }, async () => {
    w = await openPhotoWorld([twoChoices]);
    const { id } = (await w.app.inject({ method: 'POST', url: '/api/read', payload: { image: imgB64, mime: 'image/jpeg' } })).json();
    const { relay, received } = await collectJudgingRelay(w.db, w.voice, judgingPage(twoChoices, id), { at: 2, dataDir: w.dataDir });
    try {
      await expect.poll(() => w!.voice.opened.length).toBe(1);
      w.voice.emit().userText?.("I don't understand", true);
      await expect.poll(() => received.filter((m) => m.type === 'mistakeSaved').length).toBe(1);
      relay.onText(JSON.stringify({ type: 'focus', n: 1 }));
      relay.onBinary(Buffer.from([1, 2]));
      await expect.poll(() => w!.voice.audio.length).toBe(1);
      w.voice.emit().toolCalls?.([{ name: 'check_answer', callId: 'c1', args: { n: 1, answer: 'no' } }]);
      await expect.poll(() => received.filter((m) => m.type === 'mistakeSaved').length).toBe(2);
      const rows = (await w.app.inject('/api/attempts')).json().rows as Array<{ photo?: { url: string } }>;
      expect(rows.map((r) => r.photo)).toEqual([{ url: `/api/photos/${imgHash}.jpg` }, { url: `/api/photos/${imgHash}.jpg` }]);
    } finally { await relay.onClose(); }
  });

  it('LINK: reads all attempts for latestHomework beyond the 5000 default', { meta: { guards: ['R320.10'] } }, async () => {
    const { orphanFiles } = await import('./cleanup');
    w = await openPhotoWorld();
    const file = `${imgHash}.jpg`;
    const stmt = w.db.prepare('INSERT INTO attempts (id,ts,day,source,subject,skill,question,student,correct,is_right,err,worksheet_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
    w.db.exec('BEGIN');
    stmt.run('old-visible', 1, '2026-01-01', 'practice', 'math', '加法', '1+1=', '2', '2', 1, '', null);
    stmt.run('deleted-new', 99999, '2026-12-01', 'practice', 'math', '加法', '2+2=', '4', '4', 1, '', null);
    Array.from({ length: 5005 }, (_, i) => stmt.run(`p-${i}`, 10 + i, '2026-06-01', 'practice', 'math', '加法', `q${i}`, '1', '1', 1, '', null));
    w.db.exec('COMMIT');
    w.db.prepare('INSERT INTO deleted_attempts (id) VALUES (?)').run('deleted-new');
    w.db.prepare("INSERT INTO attempt_photos (attempt_id, file, origin) VALUES (?, ?, 'parent')").run('old-visible', file);
    expect(orphanFiles(w.db, OFF, [file])).toEqual([]);
  });

  it('LINK: lists the trace folder once per linkPhotos call', { meta: { guards: ['R320.11'] } }, async () => {
    const { linkPhotos } = await import('./link');
    w = await openPhotoWorld();
    writeTrace(w.dataDir, `${imgHash}.jpg`, jpeg(16, 16));
    const now = new Date(); // one save has one time; a second one would hide the rows before it
    const rows = Array.from({ length: 5 }, (_, i) => toAttempt(attemptOf({ worksheetId: wsId, question: `q${i}` }), now, `r-${i}`));
    saveAttempts(w.db, rows);
    traceCalls.count = 0;
    expect(linkPhotos(w.db, w.dataDir)).toBe(5);
    expect(traceCalls.count).toBe(1);
    expect(join(w.dataDir, 'photos')).toBeTruthy();
  });
});
