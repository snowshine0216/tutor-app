import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { parseDiaryMediaConfig, type DiaryMediaConfig } from './media-config';
import { canonicalQuery, presignR2Url, signR2Headers } from './r2-sign';
import { createR2Client } from './r2-client';
import { startFakeR2, type FakeR2 } from './fake-r2';
import { collectSecrets, redactValue } from '../tracing/redact';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { buildServer } from '../server';
import { settingsBrainFor } from '../settings/brain';
import { Writable } from 'node:stream';

const SECRET = 'fake-r2-unit';
const KEY_ID = 'test-key-id-0001';
const BUCKET = 'tutor-diary-media-test';

let r2: FakeR2 | undefined;
afterEach(async () => {
  await r2?.close();
  r2 = undefined;
});

const fullEnv = (endpoint = 'https://acc123.r2.cloudflarestorage.com') => ({
  DIARY_MEDIA_ENDPOINT: endpoint,
  DIARY_MEDIA_BUCKET: BUCKET,
  DIARY_MEDIA_KEY_ID: KEY_ID,
  DIARY_MEDIA_KEY_SECRET: SECRET,
});

describe('diary media config and secret redaction', () => {
  it('returns undefined when all vars are unset and fails naming missing vars on partial config', () => {
    expect(parseDiaryMediaConfig({})).toBeUndefined();
    expect(() => parseDiaryMediaConfig({ DIARY_MEDIA_ENDPOINT: 'https://acc.r2.cloudflarestorage.com', DIARY_MEDIA_KEY_SECRET: SECRET }))
      .toThrow(/DIARY_MEDIA_BUCKET.*DIARY_MEDIA_KEY_ID/);
    try {
      parseDiaryMediaConfig({ DIARY_MEDIA_KEY_SECRET: SECRET });
      throw new Error('should have thrown');
    } catch (e) {
      expect((e as Error).message).not.toContain(SECRET);
    }
  });

  it('validates endpoint scheme/shape and bucket name', () => {
    expect(parseDiaryMediaConfig(fullEnv())).toEqual({
      endpoint: 'https://acc123.r2.cloudflarestorage.com',
      bucket: BUCKET,
      keyId: KEY_ID,
      keySecret: SECRET,
    });
    expect(parseDiaryMediaConfig(fullEnv('http://127.0.0.1:9000/'))?.endpoint).toBe('http://127.0.0.1:9000');
    expect(() => parseDiaryMediaConfig(fullEnv('http://example.com'))).toThrow(/DIARY_MEDIA_ENDPOINT/);
    expect(() => parseDiaryMediaConfig(fullEnv('https://acc.r2.cloudflarestorage.com/subpath'))).toThrow(/DIARY_MEDIA_ENDPOINT/);
    expect(() => parseDiaryMediaConfig(fullEnv('https://user:pass@acc.r2.cloudflarestorage.com'))).toThrow(/DIARY_MEDIA_ENDPOINT/);
    expect(() => parseDiaryMediaConfig({ ...fullEnv(), DIARY_MEDIA_BUCKET: 'Bad_Bucket!' })).toThrow(/DIARY_MEDIA_BUCKET/);
  });

  it('ignores real process.env in testConfig and redacts keySecret in tracing', () => {
    const prev = process.env.DIARY_MEDIA_KEY_SECRET;
    process.env.DIARY_MEDIA_KEY_SECRET = SECRET;
    try {
      expect(testConfig().diaryMedia).toBeUndefined();
    } finally {
      if (prev === undefined) delete process.env.DIARY_MEDIA_KEY_SECRET;
      else process.env.DIARY_MEDIA_KEY_SECRET = prev;
    }
    const cfg = testConfig(fullEnv());
    const redacted = redactValue({ msg: `leak ${SECRET}`, nested: { s: SECRET } }, collectSecrets(cfg));
    expect(JSON.stringify(redacted)).not.toContain(SECRET);
    expect(redacted.msg).toContain('[redacted]');
  });
});

const checkPutPresign = (cfg: DiaryMediaConfig, now: Date) => {
  const put = presignR2Url(cfg, { method: 'PUT', key: 'diary/2026-12-30/item-1.jpg', expiresInSec: 600, contentType: 'image/jpeg', contentLength: 1234, now });
  const parsed = new URL(put.url);
  expect([parsed.origin, parsed.pathname, parsed.searchParams.get('X-Amz-Algorithm')]).toEqual([cfg.endpoint, `/${BUCKET}/diary/2026-12-30/item-1.jpg`, 'AWS4-HMAC-SHA256']);
  expect(parsed.searchParams.get('X-Amz-Credential')).toBe(`${KEY_ID}/20261230/auto/s3/aws4_request`);
  expect(parsed.searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host');
  expect(parsed.searchParams.get('X-Amz-Signature')).toBe('d0f4346877caac0f89fca1615c3bf096c357df1365372c8b7753a5fd6eeeb2bf');
  expect(put.url).not.toContain(SECRET);
};

const checkRoundTrip = async (server: FakeR2) => {
  const client = createR2Client(server.config);
  const key = 'diary/2026-12-30/clip-1.mp4';
  const payload = Buffer.from('0123456789abcdef0123456789abcdef');
  const preflight = await fetch(`${server.url}/${BUCKET}/${key}`, { method: 'OPTIONS', headers: { origin: 'http://127.0.0.1:5173', 'access-control-request-method': 'PUT' } });
  expect([preflight.status, preflight.headers.get('access-control-allow-methods')?.includes('PUT')]).toEqual([204, true]);
  const put = client.presignPut({ key, contentType: 'video/mp4', contentLength: payload.length });
  expect((await fetch(put.url, { method: 'PUT', headers: put.headers, body: payload })).status).toBe(200);
  expect(await client.headObject(key)).toEqual({ ok: true, contentLength: payload.length, contentType: 'video/mp4' });
  const rangeRes = await fetch(client.presignGet(key, 900), { headers: { Range: 'bytes=4-11' } });
  expect([rangeRes.status, rangeRes.headers.get('accept-ranges'), rangeRes.headers.get('content-range')]).toEqual([206, 'bytes', `bytes 4-11/${payload.length}`]);
  expect(Buffer.from(await rangeRes.arrayBuffer()).toString()).toBe('456789ab');
  expect([await client.deleteObject(key), await client.deleteObject(key)]).toEqual([{ ok: true, status: 204 }, { ok: true, status: 404 }]);
};

const checkRejectedPuts = async (server: FakeR2) => {
  const key = 'diary/2026-12-30/p1.jpg';
  const body = Buffer.from('hello-jpeg');
  const put = presignR2Url(server.config, { method: 'PUT', key, expiresInSec: 600, contentType: 'image/jpeg', contentLength: body.length });
  expect((await fetch(put.url, { method: 'PUT', headers: { 'content-type': 'image/png' }, body })).status).toBe(403);
  expect((await fetch(put.url, { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: Buffer.from('short') })).status).toBe(403);
  const tampered = put.url.replace(/X-Amz-Signature=[a-f0-9]+/, `X-Amz-Signature=${'0'.repeat(64)}`);
  expect((await fetch(tampered, { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body })).status).toBe(403);
  const expired = presignR2Url(server.config, { method: 'PUT', key, expiresInSec: 10, contentType: 'image/jpeg', contentLength: body.length, now: new Date(Date.now() - 60_000) });
  expect((await fetch(expired.url, { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body })).status).toBe(403);
};

const runActiveRoundTrip = async (app: Awaited<ReturnType<typeof buildServer>>, day: string) => {
  const body = Buffer.from('active-secret-check');
  const pre = (await app.inject({ method: 'POST', url: `/api/diary/${day}/media/presign`, payload: { kind: 'photo', mime: 'image/jpeg', bytes: body.length } })).json() as { id: string; uploadUrl: string; uploadHeaders: Record<string, string> };
  expect((await fetch(pre.uploadUrl, { method: 'PUT', headers: pre.uploadHeaders, body })).status).toBe(200);
  expect((await app.inject({ method: 'POST', url: `/api/diary/${day}/media/${pre.id}/commit` })).statusCode).toBe(200);
  const list = (await app.inject({ method: 'GET', url: `/api/diary/${day}/media` })).json() as { items: Array<{ id: string; url: string }> };
  expect(await (await fetch(list.items[0].url)).text()).toBe('active-secret-check');
  expect((await app.inject({ method: 'DELETE', url: `/api/diary/${day}/media/${pre.id}` })).statusCode).toBe(200);
};

const assertNoLeaks = (db: ReturnType<typeof openDb>, logs: string[]) => {
  for (const name of ['settings', 'usage', 'diary_media']) {
    const rows = JSON.stringify(db.prepare(`SELECT * FROM ${name}`).all());
    expect(rows).not.toContain(SECRET);
    expect(rows).not.toContain('X-Amz-Signature');
  }
  const allLogs = logs.join('');
  expect(allLogs).not.toContain(SECRET);
  expect(allLogs).not.toContain('X-Amz-Signature');
};

describe('SigV4 signer and fake R2', () => {
  it('produces deterministic AWS SigV4 presigned URLs and signed headers matching independent calculation', () => {
    const cfg: DiaryMediaConfig = { endpoint: 'https://acc123.r2.cloudflarestorage.com', bucket: BUCKET, keyId: KEY_ID, keySecret: SECRET };
    const now = new Date('2026-12-30T06:00:00Z');
    checkPutPresign(cfg, now);
    const head = signR2Headers(cfg, { method: 'HEAD', key: 'diary/2026-12-30/item-1.jpg', now });
    expect(head.headers.authorization).toContain(`Credential=${KEY_ID}/20261230/auto/s3/aws4_request`);
    expect(head.headers.authorization).toContain('SignedHeaders=host;x-amz-content-sha256;x-amz-date');
    expect(head.headers['x-amz-content-sha256']).toBe(createHash('sha256').update('').digest('hex'));
    expect(JSON.stringify(head)).not.toContain(SECRET);
  });

  it('completes PUT, HEAD, GET Range 206, CORS OPTIONS, and DELETE round-trip against fake R2', async () => {
    r2 = await startFakeR2({ keyId: KEY_ID, keySecret: SECRET, bucket: BUCKET });
    await checkRoundTrip(r2);
  });

  it('rejects mismatched content-type, mismatched content-length, tampered signature, and expired URLs', async () => {
    r2 = await startFakeR2({ keyId: KEY_ID, keySecret: SECRET, bucket: BUCKET });
    await checkRejectedPuts(r2);
  });

  it('sorts canonical query parameters in ASCII codepoint order, not locale order', () => {
    expect(canonicalQuery([['a', '1'], ['B', '2'], ['Z', '3'], ['b', '4'], ['a', 'B'], ['a', 'a']]))
      .toBe('B=2&Z=3&a=1&a=B&a=a&b=4');
  });

  it('never stores secrets or signatures in SQLite or logs during an active round-trip', async () => {
    r2 = await startFakeR2({ keyId: KEY_ID, keySecret: SECRET, bucket: BUCKET });
    const logs: string[] = [];
    const stream = new Writable({ write(chunk, _enc, cb) { logs.push(chunk.toString()); cb(); } });
    const db = openDb(':memory:');
    const pickBrain = () => ({ missing: 'DASHSCOPE_API_KEY' });
    const config = testConfig({ DIARY_MEDIA_ENDPOINT: r2.config.endpoint, DIARY_MEDIA_BUCKET: BUCKET, DIARY_MEDIA_KEY_ID: KEY_ID, DIARY_MEDIA_KEY_SECRET: SECRET });
    const app = await buildServer({ config, db, pickBrain, brainFor: settingsBrainFor(db, pickBrain) }, { logger: { stream } });
    try {
      await runActiveRoundTrip(app, '2026-12-30');
      assertNoLeaks(db, logs);
    } finally {
      await app.close();
      db.close();
    }
  });
});
