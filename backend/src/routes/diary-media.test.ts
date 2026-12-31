import { afterEach, describe, expect, it } from 'vitest';
import { DIARY_MAX_PHOTO_BYTES, DIARY_MAX_THUMB_BYTES, DIARY_MEDIA_MB, DIARY_MEDIA_PRESIGN_PUT_SEC } from '@tutor/shared';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { settingsBrainFor } from '../settings/brain';
import { startFakeR2, type FakeR2 } from '../diary/fake-r2';
import { createR2Client } from '../diary/r2-client';
import { sweepDiaryMedia } from '../diary/media-sweep';
import type { AppDeps } from '../deps';

let r2: FakeR2 | undefined;
const apps: Array<Awaited<ReturnType<typeof buildServer>>> = [];

afterEach(async () => {
  for (const a of apps.splice(0)) await a.close();
  await r2?.close();
  r2 = undefined;
});

const makeApp = async (withR2 = true) => {
  const db = openDb(':memory:');
  let env: Record<string, string | undefined> = {};
  if (withR2) {
    r2 = await startFakeR2();
    env = {
      DIARY_MEDIA_ENDPOINT: r2.config.endpoint,
      DIARY_MEDIA_BUCKET: r2.config.bucket,
      DIARY_MEDIA_KEY_ID: r2.config.keyId,
      DIARY_MEDIA_KEY_SECRET: r2.config.keySecret,
    };
  }
  const pickBrain = () => ({ missing: 'DASHSCOPE_API_KEY' });
  const deps: AppDeps = { config: testConfig(env), db, pickBrain, brainFor: settingsBrainFor(db, pickBrain) };
  const app = await buildServer(deps);
  apps.push(app);
  return { app, db };
};

const uploadPhoto = async (app: Awaited<ReturnType<typeof buildServer>>, day: string, body = Buffer.from('jpg-bytes'), thumb?: Buffer) => {
  const pre = await app.inject({
    method: 'POST', url: `/api/diary/${day}/media/presign`,
    payload: { kind: 'photo', mime: 'image/jpeg', bytes: body.length, ...(thumb ? { thumbBytes: thumb.length } : {}) },
  });
  expect(pre.statusCode).toBe(200);
  const p = pre.json() as { id: string; uploadUrl: string; uploadHeaders: Record<string, string>; thumbUploadUrl?: string; thumbUploadHeaders?: Record<string, string> };
  const put = await fetch(p.uploadUrl, { method: 'PUT', headers: p.uploadHeaders, body });
  expect(put.status).toBe(200);
  if (thumb && p.thumbUploadUrl) {
    const tPut = await fetch(p.thumbUploadUrl, { method: 'PUT', headers: p.thumbUploadHeaders, body: thumb });
    expect(tPut.status).toBe(200);
  }
  const commit = await app.inject({ method: 'POST', url: `/api/diary/${day}/media/${p.id}/commit` });
  expect(commit.statusCode).toBe(200);
  return commit.json().item as { id: string; url: string; thumbUrl: string | null; kind: string };
};

describe('diary media REST routes', () => {
  it('returns 503 diary_media_disabled cleanly when DIARY_MEDIA_* is unset', async () => {
    const { app } = await makeApp(false);
    expect((await app.inject({ method: 'GET', url: '/api/diary/2026-12-30/media' })).statusCode).toBe(503);
    const res = await app.inject({
      method: 'POST', url: '/api/diary/2026-12-30/media/presign',
      payload: { kind: 'photo', mime: 'image/jpeg', bytes: 10 },
    });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ code: 'diary_media_disabled' });
    expect((await app.inject({ method: 'GET', url: '/api/diary?from=2026-12-28&to=2026-12-30' })).statusCode).toBe(200);
  });

  it('supports presign, PUT, HEAD-verified commit, list, single delete, and batch delete', async () => {
    const { app } = await makeApp(true);
    const day = '2026-12-30';
    const [p1, p2, p3] = [await uploadPhoto(app, day, Buffer.from('photo-one'), Buffer.from('thumb-one')), await uploadPhoto(app, day, Buffer.from('photo-two')), await uploadPhoto(app, day, Buffer.from('photo-three'))];
    const list = (await app.inject({ method: 'GET', url: `/api/diary/${day}/media` })).json();
    expect([list.enabled, list.limits, list.items.map((i: { id: string }) => i.id)]).toEqual([true, { photos: 10, videos: 5, maxVideoSec: 120, maxVideoBytes: 150 * DIARY_MEDIA_MB }, [p1.id, p2.id, p3.id]]);
    expect(await (await fetch(list.items[0].url)).text()).toBe('photo-one');
    expect((await app.inject({ method: 'DELETE', url: `/api/diary/${day}/media/${p1.id}` })).json()).toEqual({ deleted: [p1.id] });
    const delBatch = await app.inject({ method: 'POST', url: `/api/diary/${day}/media/delete`, payload: { ids: [p2.id, p3.id] } });
    expect([...(delBatch.json().deleted as string[])].sort()).toEqual([p2.id, p3.id].sort());
    expect([r2!.size(), (await app.inject({ method: 'GET', url: `/api/diary/${day}/media` })).json().items]).toEqual([0, []]);
  });

  it('rejects commit when object is missing or size mismatches on R2 HEAD', async () => {
    const { app } = await makeApp(true);
    const day = '2026-12-30';
    const pre = (await app.inject({
      method: 'POST', url: `/api/diary/${day}/media/presign`,
      payload: { kind: 'photo', mime: 'image/jpeg', bytes: 100 },
    })).json() as { id: string };
    const missing = await app.inject({ method: 'POST', url: `/api/diary/${day}/media/${pre.id}/commit` });
    expect(missing.statusCode).toBe(409);
    expect(missing.json()).toEqual({ code: 'upload_incomplete' });

    r2!.putRaw(`diary/${day}/${pre.id}.jpg`, Buffer.alloc(50), 'image/jpeg');
    const mismatch = await app.inject({ method: 'POST', url: `/api/diary/${day}/media/${pre.id}/commit` });
    expect(mismatch.statusCode).toBe(409);
    expect(mismatch.json()).toEqual({ code: 'upload_incomplete' });
  });

  it('enforces live settings caps, preserves existing items when lowered, and blocks when cap is 0', async () => {
    const { app } = await makeApp(true);
    const day = '2026-12-30';
    const [p1, p2] = [await uploadPhoto(app, day), await uploadPhoto(app, day)];
    await app.inject({ method: 'PUT', url: '/api/settings', payload: { diaryMaxPhotos: 1, diaryMaxVideoMb: 10 } });
    const blocked = await app.inject({ method: 'POST', url: `/api/diary/${day}/media/presign`, payload: { kind: 'photo', mime: 'image/jpeg', bytes: 10 } });
    expect([blocked.statusCode, blocked.json()]).toEqual([409, { code: 'limit_reached', kind: 'photo', max: 1 }]);
    expect((await app.inject({ method: 'GET', url: `/api/diary/${day}/media` })).json().items).toHaveLength(2);
    const bigVid = await app.inject({ method: 'POST', url: `/api/diary/${day}/media/presign`, payload: { kind: 'video', mime: 'video/mp4', bytes: 10 * DIARY_MEDIA_MB + 1, durationSec: 15 } });
    expect([bigVid.statusCode, bigVid.json()]).toEqual([400, { code: 'file_too_large', maxBytes: 10 * DIARY_MEDIA_MB }]);
    await app.inject({ method: 'PUT', url: '/api/settings', payload: { diaryMaxPhotos: 0 } });
    const zero = await app.inject({ method: 'POST', url: `/api/diary/${day}/media/presign`, payload: { kind: 'photo', mime: 'image/jpeg', bytes: 10 } });
    expect([zero.statusCode, zero.json()]).toEqual([409, { code: 'limit_reached', kind: 'photo', max: 0 }]);
    expect((await app.inject({ method: 'DELETE', url: `/api/diary/${day}/media/${p1.id}` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/api/diary/${day}/media` })).json().items.map((i: { id: string }) => i.id)).toEqual([p2.id]);
  });

  it('rejects untrusted MIME, invalid day, duration > 120s, oversize photo/thumb, and batch > 15', async () => {
    const { app } = await makeApp(true);
    const bads = [
      { method: 'GET' as const, url: '/api/diary/not-a-day/media' },
      { method: 'POST' as const, url: '/api/diary/2026-12-30/media/presign', payload: { kind: 'photo', mime: 'image/svg+xml', bytes: 10 } },
      { method: 'POST' as const, url: '/api/diary/2026-12-30/media/presign', payload: { kind: 'photo', mime: 'image/jpeg', bytes: DIARY_MAX_PHOTO_BYTES + 1 } },
      { method: 'POST' as const, url: '/api/diary/2026-12-30/media/presign', payload: { kind: 'photo', mime: 'image/jpeg', bytes: 10, thumbBytes: DIARY_MAX_THUMB_BYTES + 1 } },
      { method: 'POST' as const, url: '/api/diary/2026-12-30/media/presign', payload: { kind: 'video', mime: 'video/mp4', bytes: 10, durationSec: 121 } },
      { method: 'POST' as const, url: '/api/diary/2026-12-30/media/presign', payload: { kind: 'video', mime: 'video/mp4', bytes: 10 } },
      { method: 'POST' as const, url: '/api/diary/2026-12-30/media/presign', payload: { kind: 'photo', mime: 'image/jpeg', bytes: 10, extra: 1 } },
      { method: 'POST' as const, url: '/api/diary/2026-12-30/media/delete', payload: { ids: Array.from({ length: 16 }, (_, i) => `id-${i}`) } },
    ];
    for (const req of bads) {
      const res = await app.inject(req);
      expect([400, 404]).toContain(res.statusCode);
      if (res.statusCode === 400) expect(['bad_request', 'file_too_large']).toContain(res.json().code);
    }
  });

  it('retries transiently failed R2 deletes and sweeps expired pending rows', async () => {
    const { app, db } = await makeApp(true);
    const day = '2026-12-30';
    const p = await uploadPhoto(app, day, Buffer.from('retry-me'));
    r2!.failNextDelete(1);
    expect((await app.inject({ method: 'DELETE', url: `/api/diary/${day}/media/${p.id}` })).statusCode).toBe(200);
    expect([r2!.size(), (db.prepare('SELECT status FROM diary_media WHERE id = ?').get(p.id) as { status: string }).status]).toEqual([1, 'deleting']);
    const pre = (await app.inject({ method: 'POST', url: `/api/diary/${day}/media/presign`, payload: { kind: 'photo', mime: 'image/jpeg', bytes: 4 } })).json() as { id: string };
    r2!.putRaw(`diary/${day}/${pre.id}.jpg`, Buffer.from('orph'), 'image/jpeg');
    db.prepare('UPDATE diary_media SET created = ? WHERE id = ?').run(Date.now() - 31 * 60_000, pre.id);
    expect(await sweepDiaryMedia(db, createR2Client(r2!.config))).toBe(2);
    expect([r2!.size(), db.prepare('SELECT COUNT(*) as n FROM diary_media').get()]).toEqual([0, { n: 0 }]);
  });

  it('retains cancelled pending rows until presigned PUT expires so late uploads are swept from R2', async () => {
    const { app, db } = await makeApp(true);
    const day = '2026-12-30';
    const pre = (await app.inject({
      method: 'POST', url: `/api/diary/${day}/media/presign`,
      payload: { kind: 'photo', mime: 'image/jpeg', bytes: 4 },
    })).json() as { id: string; uploadUrl: string; uploadHeaders: Record<string, string> };
    expect((await app.inject({ method: 'DELETE', url: `/api/diary/${day}/media/${pre.id}` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/api/diary/${day}/media` })).json().used.photos).toBe(0);
    expect((await fetch(pre.uploadUrl, { method: 'PUT', headers: pre.uploadHeaders, body: Buffer.from('late') })).status).toBe(200);
    expect(r2!.size()).toBe(1);
    const afterExpiry = () => Date.now() + DIARY_MEDIA_PRESIGN_PUT_SEC * 1000 + 1000;
    expect(await sweepDiaryMedia(db, createR2Client(r2!.config), { now: afterExpiry })).toBe(1);
    expect([r2!.size(), db.prepare('SELECT COUNT(*) as n FROM diary_media').get()]).toEqual([0, { n: 0 }]);
  });
});
