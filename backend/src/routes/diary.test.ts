import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { buildServer } from '../server';
import { migrate, openDb, type Db } from '../store/db';
import { testConfig } from '../test-config';
import { rowToSpan, type StoredUsageRow } from '../tracing/span';

type Ctx = { app: FastifyInstance; db: Db; logs: string[]; dataDir: string };

const makeApp = async (path = ':memory:'): Promise<Ctx> => {
  const db = openDb(path);
  const config = testConfig({});
  const logs: string[] = [];
  const stream = new Writable({ write(chunk, _enc, cb) { logs.push(String(chunk)); cb(); } });
  const app = await buildServer({
    db, config, pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ missing: 'X' }),
  }, { logger: { stream } });
  return { app, db, logs, dataDir: config.dataDir };
};

const withApp = async (fn: (ctx: Ctx) => Promise<void>) => {
  const ctx = await makeApp();
  try { await fn(ctx); } finally {
    await ctx.app.close();
    ctx.db.close();
    rmSync(ctx.dataDir, { recursive: true, force: true });
  }
};

const put = (app: FastifyInstance, day: string, payload: unknown) =>
  app.inject({ method: 'PUT', url: `/api/diary/${day}`, payload: payload as never });

const get = (app: FastifyInstance, from: string, to: string) =>
  app.inject({ method: 'GET', url: `/api/diary?from=${from}&to=${to}` });

const rawRow = (db: Db, day: string) =>
  db.prepare('SELECT day, text, version, writer, seq, updated FROM diary WHERE day = ?').get(day);

const toStoredRow = (r: Record<string, unknown>): StoredUsageRow => ({
  id: r.id as number, ts: r.ts as number, kind: r.kind as 'brain' | 'voice' | 'video',
  provider: r.provider as string, model: r.model as string, effort: (r.effort as string | null) ?? null,
  purpose: r.purpose as string, inputTokens: r.input_tokens as number, cachedInputTokens: r.cached_input_tokens as number,
  outputTokens: r.output_tokens as number, reasoningTokens: r.reasoning_tokens as number,
  inputAudioTokens: r.input_audio_tokens as number, cachedAudioTokens: r.cached_audio_tokens as number,
  outputAudioTokens: r.output_audio_tokens as number, cost: r.cost as number, currency: r.currency as string,
  latencyMs: (r.latency_ms as number | null) ?? null, ok: r.ok === 1, error: (r.error as string | null) ?? null,
  ref: (r.ref as string | null) ?? null, code: (r.code as string | null) ?? null,
  meta: typeof r.meta === 'string' ? JSON.parse(r.meta) : {},
});

const assertNoLeak = async (ctx: Ctx, marker: string, extra = '') => {
  const usageRows = ctx.db.prepare('SELECT * FROM usage ORDER BY id').all() as Record<string, unknown>[];
  const callsBody = (await ctx.app.inject({ method: 'GET', url: '/api/usage/calls' })).body;
  const traces = await Promise.all(usageRows.map(async (r) => (await ctx.app.inject({ method: 'GET', url: `/api/trace/${r.id}` })).json()));
  const spans = usageRows.map((r) => rowToSpan(toStoredRow(r), 'db-test', { host: '127.0.0.1', port: 8787 }));
  const combined = JSON.stringify({ usageRows, callsBody, traces, spans, logs: ctx.logs, extra });
  expect(combined).not.toContain(marker);
};

describe('GET and PUT /api/diary', () => {
  it('creates, updates and lists only existing diary days within 62 days', () => withApp(async ({ app }) => {
    const first = await put(app, '2026-12-28', { text: '今天很好', base: 0, writer: 'w1', seq: 1 });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ day: '2026-12-28', text: '今天很好', version: 1, merged: false });
    const next = await put(app, '2026-12-28', { text: '今天很好！', base: 1, writer: 'w2', seq: 1 });
    expect(next.json()).toEqual({ day: '2026-12-28', text: '今天很好！', version: 2, merged: false });
    const range = await get(app, '2026-12-01', '2027-01-31');
    expect(range.statusCode).toBe(200);
    expect(range.json()).toEqual({ days: [{ day: '2026-12-28', text: '今天很好！', version: 2 }] });
  }));

  it('refuses invalid ranges and strict body violations without changing data', () => withApp(async ({ app, db }) => {
    expect((await get(app, '2026-12-01', '2027-02-01')).statusCode).toBe(400);
    expect((await get(app, '2026-12-05', '2026-12-04')).statusCode).toBe(400);
    expect((await get(app, '2026-02-30', '2026-03-01')).statusCode).toBe(400);
    expect((await app.inject('/api/diary?from=2026-12-01&to=2026-12-02&extra=1')).statusCode).toBe(400);
    const bad = [
      ['2026-02-30', { text: 'a', base: 0, writer: 'w', seq: 1 }],
      ['2026-12-28', { text: 'x'.repeat(20_001), base: 0, writer: 'w', seq: 1 }],
      ['2026-12-28', { text: 'a', base: -1, writer: 'w', seq: 1 }],
      ['2026-12-28', { text: 'a', base: 0, writer: '', seq: 1 }],
      ['2026-12-28', { text: 'a', base: 0, writer: 'w', seq: 0 }],
      ['2026-12-28', { text: 'a', base: 0, writer: 'w', seq: 1, extra: true }],
    ] as const;
    for (const [day, body] of bad) expect((await put(app, day, body)).statusCode).toBe(400);
    expect(db.prepare('SELECT COUNT(*) AS n FROM diary').get()).toEqual({ n: 0 });
  }));

  it('treats same-writer stale seq as no-op and newer seq as an update after lost answer', () => withApp(async ({ app, db }) => {
    await put(app, '2026-12-28', { text: '一', base: 0, writer: 'w1', seq: 1 });
    await put(app, '2026-12-28', { text: '一二', base: 0, writer: 'w1', seq: 2 });
    const after = rawRow(db, '2026-12-28') as { version: number; text: string };
    expect(after).toMatchObject({ version: 2, text: '一二' });
    const stale = await put(app, '2026-12-28', { text: '旧的', base: 0, writer: 'w1', seq: 1 });
    expect(stale.json()).toEqual({ day: '2026-12-28', text: '一二', version: 2, merged: false });
    const same = await put(app, '2026-12-28', { text: '一二改', base: 0, writer: 'w1', seq: 2 });
    expect(same.json()).toEqual({ day: '2026-12-28', text: '一二', version: 2, merged: false });
  }));

  it('merges concurrent writers and clears row writer so repeats merge again', { meta: { guards: ['R392.1'] } }, () => withApp(async ({ app, db }) => {
    await put(app, '2026-12-28', { text: '第一台', base: 0, writer: 'a', seq: 1 });
    const merged = await put(app, '2026-12-28', { text: '第二台', base: 0, writer: 'b', seq: 1 });
    expect(merged.json()).toEqual({ day: '2026-12-28', text: '第二台\n\n第一台', version: 2, merged: true, other: '第一台' });
    expect((rawRow(db, '2026-12-28') as { writer: string }).writer).toBe('');
    const repeat = await put(app, '2026-12-28', { text: '第二台改', base: 0, writer: 'b', seq: 2 });
    expect(repeat.json()).toEqual({ day: '2026-12-28', text: '第二台改\n\n第二台\n\n第一台', version: 3, merged: true, other: '第二台\n\n第一台' });
    const contained = await put(app, '2026-12-28', { text: '第二台', base: 0, writer: 'c', seq: 1 });
    expect(contained.json()).toEqual({ day: '2026-12-28', text: '第二台改\n\n第二台\n\n第一台', version: 4, merged: true, other: '第二台改\n\n第二台\n\n第一台' });
    const superset = await put(app, '2026-12-28', { text: '前\n第二台改\n\n第二台\n\n第一台\n后', base: 0, writer: 'd', seq: 1 });
    expect(superset.json()).toEqual({ day: '2026-12-28', text: '前\n第二台改\n\n第二台\n\n第一台\n后', version: 5, merged: true, other: '第二台改\n\n第二台\n\n第一台' });
  }));

  it('returns 409 too_long without changing stored row when merge exceeds 20000', () => withApp(async ({ app, db }) => {
    const first = '甲'.repeat(12_000);
    await put(app, '2026-12-28', { text: first, base: 0, writer: 'a', seq: 1 });
    const res = await put(app, '2026-12-28', { text: '乙'.repeat(12_000), base: 0, writer: 'b', seq: 1 });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ code: 'too_long', text: first, version: 1 });
    expect(rawRow(db, '2026-12-28')).toMatchObject({ text: first, version: 1, writer: 'a', seq: 1 });
  }));

  // 409 too_long is the one exception: it returns the stored text to the page for the conflict message.
  it('keeps marked diary text out of logs, usage, traces, spans and error answers', { meta: { guards: ['R392.2'] } }, () => withApp(async (ctx) => {
    const secret = '隐私日记标记九五二七';
    const ok = await put(ctx.app, '2026-12-28', { text: secret, base: 0, writer: 'a', seq: 1 });
    expect(ok.statusCode).toBe(200);
    const bad = await put(ctx.app, '2026-12-28', { text: secret, base: 0, writer: 'a', seq: 1, extra: 1 });
    expect(bad.statusCode).toBe(400);
    const longRes = await put(ctx.app, '2026-12-28', { text: secret + '乙'.repeat(20_000), base: 0, writer: 'b', seq: 1 });
    expect(longRes.statusCode).toBe(400);
    ctx.db.exec("CREATE TRIGGER fail_diary BEFORE UPDATE ON diary BEGIN SELECT RAISE(ABORT, 'diary_fail'); END");
    const boom = await put(ctx.app, '2026-12-28', { text: secret + '新', base: 1, writer: 'c', seq: 1 });
    expect(boom.statusCode).toBe(500);
    const conflict = await put(ctx.app, '2026-12-28', { text: '丙'.repeat(19_995), base: 0, writer: 'd', seq: 1 });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json()).toEqual({ code: 'too_long', text: secret, version: 1 });
    const errText = bad.body + longRes.body + boom.body;
    expect(ctx.logs.join('')).toContain('/api/diary/2026-12-28');
    await assertNoLeak(ctx, secret, errText);
    await assertNoLeak(ctx, '丙丙丙');
  }));

  it('persists diary rows across schema_version rollback to 16 and re-migration', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-t164-'));
    const file = join(dir, 'diary.db');
    try {
      const ctx1 = await makeApp(file);
      await put(ctx1.app, '2026-12-28', { text: '回滚也要在', base: 0, writer: 'a', seq: 1 });
      await ctx1.app.close(); ctx1.db.close();
      const ctx2 = await makeApp(file);
      ctx2.db.exec('UPDATE schema_version SET version = 16');
      migrate(ctx2.db);
      expect((await get(ctx2.app, '2026-12-28', '2026-12-28')).json())
        .toEqual({ days: [{ day: '2026-12-28', text: '回滚也要在', version: 1 }] });
      await ctx2.app.close(); ctx2.db.close();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
