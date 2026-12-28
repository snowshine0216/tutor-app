import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { saveAttempts, toAttempt } from '../memory/attempts';
import { putPhoto } from '../photos/store';
import { fakeProvider } from '../brain/fake';
import { b64, jpeg } from '../figures/test-images';
import type { AppDeps } from '../deps';

const tempDirs: string[] = [];
afterEach(() => tempDirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const mathReply = (offset = 0) => JSON.stringify({
  items: [1, 2, 3, 4, 5, 6].map((l) => {
    const n = l + offset;
    return {
      level: l,
      q_zh: l % 3 === 1 ? `9 + ${n} = ?` : l % 3 === 2 ? `□ + 1 = ${10 + n}` : `小猫有9条鱼，又得到${n}条，一共有几条？`,
      q_en: '', answer: String(9 + n), check: { kind: 'arith', expr: `9+${n}` }, choices: [],
    };
  }),
});

const makeWorld = async (opts: { missingGrading?: boolean; missingPractice?: boolean; blockTrace?: boolean } = {}) => {
  const config = testConfig({});
  const dataDir = config.dataDir;
  tempDirs.push(dataDir);
  if (opts.blockTrace) writeFileSync(join(dataDir, 'trace'), 'block-dir');
  const db = openDb(':memory:');
  const practiceProvider = fakeProvider([mathReply(0), mathReply(6)], 'deepseek-flash');
  const gradingProvider = fakeProvider([mathReply(0), mathReply(6)], 'qwen-flash');
  gradingProvider.id = 'qwen';
  const deps: AppDeps = {
    config,
    db,
    brainFor: (slot) => {
      if (slot === 'grading') return opts.missingGrading ? { missing: 'DASHSCOPE_API_KEY' } : { provider: gradingProvider, effort: 'off' };
      return opts.missingPractice ? { missing: 'DEEPSEEK_API_KEY' } : { provider: practiceProvider, effort: 'off' };
    },
    pickBrain: () => ({ missing: 'X' }),
  };
  const app = await buildServer(deps);
  return { app, db, dataDir, practiceProvider, gradingProvider, close: async () => { await app.close(); db.close(); } };
};

const seedAttempt = (db: ReturnType<typeof openDb>, id: string, subject: 'math' | 'english' = 'math', opts: { deleted?: boolean; photoFile?: string } = {}) => {
  saveAttempts(db, [toAttempt({ source: 'homework', subject, skill: '加法', question: `${id} Q`, student: '1', correct: '2', right: false, err: 'careless' }, new Date('2026-12-20'), id)]);
  if (opts.deleted) db.prepare('INSERT INTO deleted_attempts (id) VALUES (?)').run(id);
  if (opts.photoFile) db.prepare('INSERT INTO attempt_photos (attempt_id, file, origin) VALUES (?, ?, ?)').run(id, opts.photoFile, 'parent');
};

const goodJpegB64 = (w = 16, h = 16) => b64(jpeg(w, h));
const basePayload = (attemptIds: string[], photos: unknown[]) => ({
  subject: 'math', skill: '加法', count: 6, attemptIds,
  mistakes: attemptIds.map((id) => ({ id, question: `${id} Q`, student: '1', correct: '2' })),
  photos,
});

describe('T158 POST /api/practice photo validation', () => {
  it('refuses photos on knowledge/single-topic requests and all invalid photo inputs before calling any model', { meta: { guards: ['R395.5'] } }, async () => {
    const w = await makeWorld();
    try {
      const savedFile = putPhoto(w.dataDir, jpeg(16, 16), 'jpg');
      seedAttempt(w.db, 'a1', 'math', { photoFile: savedFile });
      seedAttempt(w.db, 'foreign', 'math', { photoFile: savedFile });
      seedAttempt(w.db, 'del', 'math', { deleted: true, photoFile: savedFile });
      seedAttempt(w.db, 'eng', 'english', { photoFile: savedFile });
      seedAttempt(w.db, 'nophoto', 'math');
      seedAttempt(w.db, 'gone', 'math', { photoFile: `${'a'.repeat(64)}.jpg` });

      const cases: Array<[string, Record<string, unknown>, string]> = [
        ['single-topic with photos', { subject: 'math', skill: '加法', photos: [{ image: goodJpegB64() }] }, 'bad_photo'],
        ['knowledge with photos', { subject: 'math', skill: '综合', knowledgeIds: [1], count: 6, photos: [{ image: goodJpegB64() }] }, 'bad_photo'],
        ['single-topic with empty photos', { subject: 'math', skill: '加法', photos: [] }, 'bad_photo'],
        ['more than 6 photos', basePayload(['a1'], Array.from({ length: 7 }, () => ({ image: goodJpegB64() }))), 'too_many_photos'],
        ['attempt not in attemptIds', basePayload(['a1'], [{ attempt: 'foreign' }]), 'bad_photo'],
        ['deleted attempt', basePayload(['del'], [{ attempt: 'del' }]), 'bad_photo'],
        ['wrong subject attempt', basePayload(['eng'], [{ attempt: 'eng' }]), 'bad_photo'],
        ['attempt without photo', basePayload(['nophoto'], [{ attempt: 'nophoto' }]), 'bad_photo'],
        ['attempt with missing file', basePayload(['gone'], [{ attempt: 'gone' }]), 'bad_photo'],
        ['invalid base64 image', basePayload(['a1'], [{ image: 'not-a-jpeg!' }]), 'bad_image'],
        ['non-jpeg bytes', basePayload(['a1'], [{ image: Buffer.from('hello world').toString('base64') }]), 'bad_image'],
        ['fileName rejected', basePayload(['a1'], [{ fileName: 'a.jpg' }]), 'bad_photo'],
        ['url rejected', basePayload(['a1'], [{ url: '/api/photos/x.jpg' }]), 'bad_photo'],
      ];
      for (const [label, payload, code] of cases) {
        const res = await w.app.inject({ method: 'POST', url: '/api/practice', payload });
        expect([label, res.statusCode, res.json().code]).toEqual([label, 400, code]);
        expect(res.json().message).toMatch(/[\u4e00-\u9fff]/);
      }
      expect(w.practiceProvider.calls).toHaveLength(0);
      expect(w.gradingProvider.calls).toHaveLength(0);
      expect(w.db.prepare('SELECT COUNT(*) AS n FROM usage').get()).toEqual({ n: 0 });
      expect(existsSync(join(w.dataDir, 'trace'))).toBe(false);
    } finally { await w.close(); }
  });

  it('gives /api/practice enough body size for 6 allowed uploads while other routes keep 15 MB', { meta: { guards: ['R395.6'] } }, async () => {
    const w = await makeWorld();
    try {
      const big = JSON.stringify({ note: 'x'.repeat(16 * 1024 * 1024) });
      const other = await w.app.inject({ method: 'PUT', url: '/api/settings', headers: { 'content-type': 'application/json' }, payload: big });
      expect(other.statusCode).toBe(413);
      const prac = await w.app.inject({ method: 'POST', url: '/api/practice', headers: { 'content-type': 'application/json' }, payload: JSON.stringify({ ...basePayload(['a1'], [{ image: 'A'.repeat(16 * 1024 * 1024) }]) }) });
      expect(prac.statusCode).toBe(400);
      expect(prac.json().code).toBe('bad_image');
    } finally { await w.close(); }
  });
});

describe('T158 model choice, keepImage and no photo storage', () => {
  it('uses grading model with purpose practice for all groups when any photo is attached, and reports missing key', { meta: { guards: ['R395.7'] } }, async () => {
    const w = await makeWorld();
    try {
      const savedFile = putPhoto(w.dataDir, jpeg(16, 16), 'jpg');
      seedAttempt(w.db, 'a1', 'math', { photoFile: savedFile });
      seedAttempt(w.db, 'a2', 'math');
      const withPhoto = await w.app.inject({
        method: 'POST', url: '/api/practice',
        payload: { ...basePayload(['a1', 'a2'], [{ attempt: 'a1' }]), count: 12 },
      });
      expect(withPhoto.statusCode).toBe(200);
      expect(w.gradingProvider.calls).toHaveLength(2);
      expect(w.practiceProvider.calls).toHaveLength(0);
      expect(w.gradingProvider.calls[0].images).toHaveLength(1);
      expect('images' in w.gradingProvider.calls[1]).toBe(false);
      const usageRows = w.db.prepare('SELECT model, purpose FROM usage').all() as { model: string; purpose: string }[];
      expect(usageRows).toEqual([{ model: 'qwen-flash', purpose: 'practice' }, { model: 'qwen-flash', purpose: 'practice' }]);

      const withoutPhoto = await w.app.inject({ method: 'POST', url: '/api/practice', payload: basePayload(['a1'], []) });
      expect(withoutPhoto.statusCode).toBe(200);
      expect(w.practiceProvider.calls).toHaveLength(1);
    } finally { await w.close(); }

    const noKey = await makeWorld({ missingGrading: true });
    try {
      seedAttempt(noKey.db, 'a1', 'math');
      const res = await noKey.app.inject({ method: 'POST', url: '/api/practice', payload: basePayload(['a1'], [{ image: goodJpegB64() }]) });
      expect([res.statusCode, res.json().code, res.json().missing]).toEqual([503, 'provider_unavailable', 'DASHSCOPE_API_KEY']);
    } finally { await noKey.close(); }
  });

  it('keeps uploaded photos only in trace, never in attempts or photos/, and survives keepImage failure', { meta: { guards: ['R395.8'] } }, async () => {
    const w = await makeWorld();
    try {
      seedAttempt(w.db, 'a1', 'math');
      const img = goodJpegB64(20, 20);
      const res = await w.app.inject({ method: 'POST', url: '/api/practice', payload: basePayload(['a1'], [{ image: img }]) });
      expect(res.statusCode).toBe(200);
      expect(w.db.prepare('SELECT COUNT(*) AS n FROM attempts').get()).toEqual({ n: 1 });
      expect(w.db.prepare('SELECT COUNT(*) AS n FROM attempt_photos').get()).toEqual({ n: 0 });
      expect(existsSync(join(w.dataDir, 'photos'))).toBe(false);
      expect(readdirSync(join(w.dataDir, 'trace'))).toHaveLength(1);
      const meta = JSON.parse((w.db.prepare('SELECT meta FROM usage LIMIT 1').get() as { meta: string }).meta);
      expect(meta.images).toHaveLength(1);
    } finally { await w.close(); }

    const w2 = await makeWorld({ blockTrace: true });
    try {
      seedAttempt(w2.db, 'a1', 'math');
      const res = await w2.app.inject({ method: 'POST', url: '/api/practice', payload: basePayload(['a1'], [{ image: goodJpegB64(24, 24) }]) });
      expect(res.statusCode).toBe(200);
      const meta = JSON.parse((w2.db.prepare('SELECT meta FROM usage LIMIT 1').get() as { meta: string }).meta);
      expect(meta.images).toEqual([]);
    } finally { await w2.close(); }
  });
});
