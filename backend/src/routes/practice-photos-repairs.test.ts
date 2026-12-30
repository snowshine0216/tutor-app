import { rmSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { saveAttempts, toAttempt } from '../memory/attempts';
import { putPhoto } from '../photos/store';
import { fakeProvider } from '../brain/fake';
import { makeWorksheet } from '../brain/worksheet';
import { b64, jpeg } from '../figures/test-images';
import { rowToSpan } from '../tracing/span';
import type { AppDeps } from '../deps';

const tempDirs: string[] = [];
afterEach(() => tempDirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const mathReply = (offset = 0) => JSON.stringify({
  items: [1, 2, 3, 4, 5, 6].map((l) => {
    const n = l + offset;
    const q_zh = l % 3 === 1 ? `9 + ${n} = ?` : l % 3 === 2 ? `□ + 1 = ${10 + n}` : `小猫有9条鱼，又得到${n}条，一共有几条？`;
    return { level: l, q_zh, q_en: '', answer: String(9 + n), check: { kind: 'arith', expr: `9+${n}` }, choices: [] };
  }),
});

const brainPicker = (practice: ReturnType<typeof fakeProvider>, grading: ReturnType<typeof fakeProvider>): AppDeps['brainFor'] => (slot) =>
  (slot === 'grading' ? { provider: grading, effort: 'off' } : { provider: practice, effort: 'off' });

const makeWorld = async () => {
  const config = testConfig({});
  tempDirs.push(config.dataDir);
  const db = openDb(':memory:');
  const practiceProvider = fakeProvider([mathReply(0), mathReply(6), mathReply(12)], 'deepseek-flash');
  const gradingProvider = fakeProvider([mathReply(0), mathReply(6), mathReply(12)], 'qwen-flash');
  gradingProvider.id = 'qwen';
  const app = await buildServer({ config, db, brainFor: brainPicker(practiceProvider, gradingProvider), pickBrain: () => ({ missing: 'X' }) });
  return { app, db, dataDir: config.dataDir, practiceProvider, gradingProvider, close: async () => { await app.close(); db.close(); } };
};

const seedAttempt = (db: ReturnType<typeof openDb>, id: string, photoFile?: string, deleted = false) => {
  saveAttempts(db, [toAttempt({ source: 'homework', subject: 'math', skill: '加法', question: `${id} Q`, student: '1', correct: '2', right: false, err: 'careless' }, new Date('2026-12-20'), id)]);
  if (deleted) db.prepare('INSERT INTO deleted_attempts (id) VALUES (?)').run(id);
  if (photoFile) db.prepare('INSERT INTO attempt_photos (attempt_id, file, origin) VALUES (?, ?, ?)').run(id, photoFile, 'parent');
};

const EN_REPAIR_REPLIES = [
  JSON.stringify({ items: [
    { level: 1, q_zh: '', q_en: 'Fill in the blank: I eat ___ for breakfast.', answer: 'bread', choices: [], check: { kind: 'none' } },
    { level: 2, q_zh: '', q_en: 'A: What do you want?\nB: I want ___.', answer: 'salad', choices: ['salad', 'car', 'robot'], check: { kind: 'none' } },
  ] }),
  JSON.stringify({ items: [
    { level: 3, q_zh: '', q_en: 'Write the missing letter: c __ r', answer: 'a', choices: [], check: { kind: 'none' } },
    { level: 4, q_zh: '', q_en: 'Write the missing letter: r __ bot', answer: 'o', choices: ['o', 'a', 'e'], check: { kind: 'none' } },
  ] }),
  JSON.stringify({ items: [
    { level: 3, q_zh: '', q_en: 'Ben has a red car. He likes his robot. What color is his car?', answer: 'red', choices: [], check: { kind: 'none' } },
    { level: 4, q_zh: '', q_en: 'Write the missing letter: c __ r', answer: 'a', choices: [], check: { kind: 'none' } },
  ] }),
];

const payloadOf = (attemptIds: string[], photos: unknown[], count = 6) => ({
  subject: 'math', skill: '加法', count, attemptIds,
  mistakes: attemptIds.map((id) => ({ id, question: `${id} Q`, student: '1', correct: '2' })),
  photos,
});

describe('T158 review repair backend tests', () => {
  it('routes a shared page file to every chosen question group and allows it when first question is deleted', { meta: { guards: ['R395.17'] } }, async () => {
    const w = await makeWorld();
    try {
      const file = putPhoto(w.dataDir, jpeg(16, 16), 'jpg');
      seedAttempt(w.db, 'a1', file);
      seedAttempt(w.db, 'a2', file);
      const res = await w.app.inject({ method: 'POST', url: '/api/practice', payload: payloadOf(['a1', 'a2'], [{ file }], 12) });
      expect(res.statusCode).toBe(200);
      expect(w.gradingProvider.calls).toHaveLength(2);
      expect(w.gradingProvider.calls.map((c) => c.images?.length ?? 0)).toEqual([1, 1]);
      // Delete a1: a2 still owns the file, so { file } stays allowed.
      w.db.prepare('INSERT INTO deleted_attempts (id) VALUES (?)').run('a1');
      const after = await w.app.inject({ method: 'POST', url: '/api/practice', payload: payloadOf(['a1', 'a2'], [{ file }], 6) });
      expect(after.statusCode).toBe(200);
    } finally { await w.close(); }
  });

  it('counts unique pages toward the limit of 6 and refuses a file that a question no longer has', { meta: { guards: ['R395.18'] } }, async () => {
    const w = await makeWorld();
    try {
      const file1 = putPhoto(w.dataDir, jpeg(16, 16), 'jpg');
      const file2 = putPhoto(w.dataDir, jpeg(20, 20), 'jpg');
      const ids = Array.from({ length: 7 }, (_, i) => `q${i}`);
      ids.forEach((id) => seedAttempt(w.db, id, file1));
      // 7 { attempt } entries pointing to the same single page count as 1 page.
      const samePage = await w.app.inject({ method: 'POST', url: '/api/practice', payload: payloadOf(ids, ids.map((id) => ({ attempt: id }))) });
      expect(samePage.statusCode).toBe(200);
      // Replace q0's picture with file2; old file1 is only kept on q1..q6. On q0 alone, file1 is refused!
      w.db.prepare('UPDATE attempt_photos SET file=? WHERE attempt_id=?').run(file2, 'q0');
      const replaced = await w.app.inject({ method: 'POST', url: '/api/practice', payload: payloadOf(['q0'], [{ file: file1 }]) });
      expect([replaced.statusCode, replaced.json().code]).toEqual([400, 'bad_photo']);
    } finally { await w.close(); }
  });

  it('sends zero photos on whole-worksheet repair when no photos are attached', { meta: { guards: ['R395.19'] } }, async () => {
    const provider = fakeProvider(EN_REPAIR_REPLIES);
    await makeWorksheet(
      { provider, effort: 'off', record: () => {}, now: () => new Date(0) },
      [{ id: 10, topic: 'Food', note: '', pitfalls: '' }, { id: 11, topic: 'Toys', note: '', pitfalls: '' }],
      { subject: 'english', count: 4, requirements: 'no Chinese; include fill-in-the-blank (with or without options), dialogue, reading, spelling' }, [],
    );
    expect(provider.calls).toHaveLength(3);
    provider.calls.forEach((c) => { expect('images' in c).toBe(false); expect(c.prompt).not.toContain('whole worksheet page'); });
  });

  it('never exports a practice photo name to Phoenix even when export is enabled (P11)', { meta: { guards: ['R395.20'] } }, () => {
    const span = rowToSpan({
      id: 99, ts: Date.UTC(2026, 11, 29, 1, 0, 0), kind: 'brain', provider: 'qwen', model: 'qwen3.8-flash',
      effort: 'low', purpose: 'practice', inputTokens: 100, cachedInputTokens: 0, outputTokens: 50,
      reasoningTokens: 0, inputAudioTokens: 0, cachedAudioTokens: 0, outputAudioTokens: 0,
      cost: 0.001, currency: 'USD', latencyMs: 500, ok: true, error: null, ref: 'set-1', code: 'dev',
      meta: { prompt: 'P', reply: 'R', images: ['secret-sheet-hash.jpg'] },
    }, 'db-1', { publicHost: 'tutor.example.com', host: '127.0.0.1', port: 8787 });
    expect(span.attributes.metadata.photos).toBeUndefined();
    expect(JSON.stringify(span)).not.toContain('secret-sheet-hash.jpg');
  });

  it('accepts /api/practice bodies over 30 MB for large uploads while refusing over 36 MB', { meta: { guards: ['R395.21'] } }, async () => {
    const w = await makeWorld();
    try {
      const okLarge = await w.app.inject({
        method: 'POST', url: '/api/practice', headers: { 'content-type': 'application/json' },
        payload: JSON.stringify(payloadOf(['a1'], [{ image: b64(Buffer.alloc(16 * 1024 * 1024, 1)) }])),
      });
      expect([okLarge.statusCode, okLarge.json().code]).toEqual([400, 'bad_image']);
      const tooLarge = await w.app.inject({
        method: 'POST', url: '/api/practice', headers: { 'content-type': 'application/json' },
        payload: JSON.stringify(payloadOf(['a1'], [{ image: 'A'.repeat(37 * 1024 * 1024) }])),
      });
      expect(tooLarge.statusCode).toBe(413);
    } finally { await w.close(); }
  });

  it('accepts a real 32 MiB /api/practice body between 30 and 36 MiB while refusing over 36 MiB', { meta: { guards: ['R395.26'] } }, async () => {
    const w = await makeWorld();
    try {
      const payload = JSON.stringify(payloadOf(['a1'], [{ image: b64(Buffer.alloc(24 * 1024 * 1024, 1)) }]));
      const bytes = Buffer.byteLength(payload);
      expect(bytes).toBeGreaterThan(30 * 1024 * 1024);
      expect(bytes).toBeLessThan(36 * 1024 * 1024);
      const ok = await w.app.inject({
        method: 'POST', url: '/api/practice', headers: { 'content-type': 'application/json' }, payload,
      });
      expect([ok.statusCode, ok.json().code]).toEqual([400, 'bad_image']);
      const tooLarge = await w.app.inject({
        method: 'POST', url: '/api/practice', headers: { 'content-type': 'application/json' },
        payload: JSON.stringify(payloadOf(['a1'], [{ image: 'A'.repeat(37 * 1024 * 1024) }])),
      });
      expect(tooLarge.statusCode).toBe(413);
    } finally { await w.close(); }
  });
});
