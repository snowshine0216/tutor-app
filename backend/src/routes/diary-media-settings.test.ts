import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, applyPatch, fromStored } from '../settings/schema';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { settingsBrainFor } from '../settings/brain';
import type { AppDeps } from '../deps';

const setup = (env: Record<string, string | undefined> = {}) => {
  const db = openDb(':memory:');
  const pickBrain = () => ({ missing: 'DASHSCOPE_API_KEY' });
  const deps: AppDeps = { config: testConfig(env), db, pickBrain, brainFor: settingsBrainFor(db, pickBrain) };
  return { db, app: buildServer(deps) };
};

describe('diary media settings schema and API', () => {
  it('defaults diary media limits and keeps valid stored values', () => {
    expect(DEFAULT_SETTINGS.diaryMaxPhotos).toBe(10);
    expect(DEFAULT_SETTINGS.diaryMaxVideos).toBe(5);
    expect(DEFAULT_SETTINGS.diaryMaxVideoMb).toBe(150);
    expect(fromStored({ diaryMaxPhotos: 0, diaryMaxVideos: 20, diaryMaxVideoMb: 500 })).toMatchObject({
      diaryMaxPhotos: 0, diaryMaxVideos: 20, diaryMaxVideoMb: 500,
    });
    expect(fromStored({ diaryMaxPhotos: -1, diaryMaxVideos: 99, diaryMaxVideoMb: 5 })).toMatchObject({
      diaryMaxPhotos: 10, diaryMaxVideos: 5, diaryMaxVideoMb: 150,
    });
  });

  it('rejects out-of-range and non-integer values', () => {
    const bad: Array<[Record<string, unknown>, string]> = [
      [{ diaryMaxPhotos: -1 }, 'diaryMaxPhotos'],
      [{ diaryMaxPhotos: 51 }, 'diaryMaxPhotos'],
      [{ diaryMaxPhotos: 1.5 }, 'diaryMaxPhotos'],
      [{ diaryMaxVideos: -1 }, 'diaryMaxVideos'],
      [{ diaryMaxVideos: 21 }, 'diaryMaxVideos'],
      [{ diaryMaxVideos: 2.2 }, 'diaryMaxVideos'],
      [{ diaryMaxVideoMb: 9 }, 'diaryMaxVideoMb'],
      [{ diaryMaxVideoMb: 501 }, 'diaryMaxVideoMb'],
      [{ diaryMaxVideoMb: 100.5 }, 'diaryMaxVideoMb'],
    ];
    for (const [patch, field] of bad) {
      const r = applyPatch(DEFAULT_SETTINGS, patch);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.fields[field]).toBeTruthy();
    }
  });

  it('persists valid limits and exposes diaryMedia.enabled on /api/settings', async () => {
    const { app } = setup();
    const a = await app;
    const initial = (await a.inject({ method: 'GET', url: '/api/settings' })).json();
    expect(initial.diaryMedia).toEqual({ enabled: false });
    expect(initial.settings).toMatchObject({ diaryMaxPhotos: 10, diaryMaxVideos: 5, diaryMaxVideoMb: 150 });
    const put = await a.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { diaryMaxPhotos: 0, diaryMaxVideos: 2, diaryMaxVideoMb: 10 },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json().settings).toMatchObject({ diaryMaxPhotos: 0, diaryMaxVideos: 2, diaryMaxVideoMb: 10 });
    const bad = await a.inject({ method: 'PUT', url: '/api/settings', payload: { diaryMaxPhotos: 51 } });
    expect(bad.statusCode).toBe(400);
    await a.close();
  });
});
