import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveProfile } from '@tutor/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { b64, jpeg, png } from '../figures/test-images';
import { saveAttempts, toAttempt } from '../memory/attempts';
import { summarize } from '../memory/summary';
import { listAttempts } from '../memory/attempts';
import { OFF } from '../figures/feature';
import { readingFor, voiceTools } from '../routes/voice';
import { personaFor } from '../voice/persona';
import { DEFAULT_SETTINGS } from '../settings/schema';
import { attemptOf, hashOf, openPhotoWorld, paddedJpeg, photoFiles, readReply, writeTrace, type World } from './test-helpers';

let w: World | undefined;
afterEach(async () => { await w?.close(); w = undefined; });

const validJpg = b64(jpeg(16, 16));

const setupRow = async () => {
  w = await openPhotoWorld();
  saveAttempts(w.db, [toAttempt(attemptOf(), new Date(100), 'r1')]);
  return w;
};

describe('upload, safe and private rules', () => {
  it('UPLOAD: rejects wrong mime type with 400 and changes nothing', { meta: { guards: ['R320.21'] } }, async () => {
    const world = await setupRow();
    const res = await world.app.inject({ method: 'PUT', url: '/api/attempts/r1/photo', payload: { image: validJpg, mime: 'image/png' } });
    expect(res.statusCode).toBe(400);
    expect(photoFiles(world.dataDir)).toEqual([]);
    expect(world.db.prepare('SELECT count(*) AS n FROM attempt_photos').get()).toEqual({ n: 0 });
  });

  it('UPLOAD: rejects PNG bytes declared as JPEG with 400 and changes nothing', { meta: { guards: ['R320.22'] } }, async () => {
    const world = await setupRow();
    const res = await world.app.inject({ method: 'PUT', url: '/api/attempts/r1/photo', payload: { image: b64(png(1)), mime: 'image/jpeg' } });
    expect(res.statusCode).toBe(400);
    expect(photoFiles(world.dataDir)).toEqual([]);
  });

  it('UPLOAD: rejects header-only JPEG with 400 and changes nothing', { meta: { guards: ['R320.23'] } }, async () => {
    const world = await setupRow();
    const headerOnly = b64(Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 8, 0, 8, 0, 8, 1, 1, 0x11, 0, 0xff, 0xd9]));
    const res = await world.app.inject({ method: 'PUT', url: '/api/attempts/r1/photo', payload: { image: headerOnly, mime: 'image/jpeg' } });
    expect(res.statusCode).toBe(400);
    expect(photoFiles(world.dataDir)).toEqual([]);
  });

  it('UPLOAD: rejects JPEG larger than 4 MB with 413 and changes nothing', { meta: { guards: ['R320.24'] } }, async () => {
    const world = await setupRow();
    const tooBig = b64(Buffer.alloc(4 * 1024 * 1024 + 1));
    const res = await world.app.inject({ method: 'PUT', url: '/api/attempts/r1/photo', payload: { image: tooBig, mime: 'image/jpeg' } });
    expect(res.statusCode).toBe(413);
    expect(photoFiles(world.dataDir)).toEqual([]);
  });

  it('UPLOAD: rejects JPEG over 2048 px a side with 400 and changes nothing', { meta: { guards: ['R320.25'] } }, async () => {
    const world = await setupRow();
    const res = await world.app.inject({ method: 'PUT', url: '/api/attempts/r1/photo', payload: { image: b64(jpeg(2049, 16)), mime: 'image/jpeg' } });
    expect(res.statusCode).toBe(400);
    expect(photoFiles(world.dataDir)).toEqual([]);
  });

  it('UPLOAD: rejects unknown and deleted row with 404 and changes nothing', { meta: { guards: ['R320.26'] } }, async () => {
    const world = await setupRow();
    expect((await world.app.inject({ method: 'PUT', url: '/api/attempts/missing/photo', payload: { image: validJpg, mime: 'image/jpeg' } })).statusCode).toBe(404);
    await world.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: ['r1'] } });
    expect((await world.app.inject({ method: 'PUT', url: '/api/attempts/r1/photo', payload: { image: validJpg, mime: 'image/jpeg' } })).statusCode).toBe(404);
    expect(photoFiles(world.dataDir)).toEqual([]);
  });

  it('UPLOAD: accepts a valid JPEG over 512 KB (figures limit does not apply)', { meta: { guards: ['R320.27'] } }, async () => {
    const world = await setupRow();
    const big = paddedJpeg(600 * 1024);
    const res = await world.app.inject({ method: 'PUT', url: '/api/attempts/r1/photo', payload: { image: b64(big), mime: 'image/jpeg' } });
    expect(res.statusCode).toBe(200);
    expect(res.json().photo.url).toMatch(/^\/api\/photos\/[a-f0-9]{64}\.jpg$/);
  });

  it('SAFE: when linking throws, POST /api/attempts, voice save and server start still succeed', { meta: { guards: ['R320.28'] } }, async () => {
    w = await openPhotoWorld();
    const hash = hashOf(validJpg);
    writeTrace(w.dataDir, `${hash}.jpg`, jpeg(16, 16));
    writeFileSync(join(w.dataDir, 'photos'), 'blocker'); // mkdirSync(photos) throws EEXIST/ENOTDIR
    const post = await w.app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [attemptOf({ worksheetId: hash.slice(0, 16) })] } });
    expect(post.statusCode).toBe(200);
    const tools = voiceTools({ db: w.db, config: { dataDir: w.dataDir } as never, figures: OFF } as never, DEFAULT_SETTINGS, resolveProfile());
    expect(() => tools.save!([attemptOf({ worksheetId: hash.slice(0, 16) })])).not.toThrow();
    const dir = w.dataDir;
    await w.close();
    w = await openPhotoWorld([], dir);
    expect((await w.app.inject('/api/health')).statusCode).toBe(200);
  });

  it('PRIVATE: no photo field or file name in voice instructions, learner summary or model prompt', { meta: { guards: ['R320.29'] } }, async () => {
    w = await openPhotoWorld([readReply(), '{"reply":"Think?"}']);
    const hash = hashOf(validJpg);
    const { id } = (await w.app.inject({ method: 'POST', url: '/api/read', payload: { image: validJpg, mime: 'image/jpeg' } })).json();
    await w.app.inject({ method: 'POST', url: '/api/read/review', payload: { id, n: 1 } });
    await w.app.inject({ method: 'POST', url: '/api/read/ask', payload: { id, n: 1, question: 'help' } });
    const summary = JSON.stringify(summarize(listAttempts(w.db, OFF), new Date()));
    const page = { lesson: { id, subject: 'english', points: [], questions: [{ n: 1, sentence: 'cat', options: [], keywords: [], meaning: 'm', prompt: 'p?', answer: 'a' }] }, turns: [], photo: `${hash}.jpg` };
    const instructions = personaFor({ ...DEFAULT_SETTINGS, reading: readingFor(page as never) });
    const prompts = w.provider.calls.map((c) => c.prompt).join('\n');
    for (const text of [summary, instructions, prompts]) {
      expect(text).not.toContain(hash);
      expect(text).not.toContain('/api/photos/');
      expect(text).not.toContain('"photo"');
    }
  });
});
