import { describe, it, expect } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { recentUsage } from '../usage/ledger';
import { saveSettings } from '../settings/repo';
import { DEFAULT_SETTINGS } from '../settings/schema';
import { pcmFromWav } from '../voice/wav';
import { fakeVoice } from '../voice/fake-provider';
import type { AppDeps } from '../deps';

const setup = (voice: AppDeps['voice'], env: Record<string, string> = {}) => {
  const db = openDb(':memory:');
  const deps: AppDeps = { config: testConfig(env), db, brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }), voice };
  return { db, app: buildServer(deps) };
};

describe('POST /api/speak (Doubao read-aloud)', () => {
  it('returns 24 kHz WAV with the voice and speed from Settings, and logs a voice usage row', async () => {
    const f = fakeVoice();
    const { db, app } = setup(() => f.provider);
    saveSettings(db, { ...DEFAULT_SETTINGS, voice: 'zh_female_xiaohe_uranus_bigtts', speed: 10 });
    const res = await (await app).inject({ method: 'POST', url: '/api/speak', payload: { text: '你真棒！' } });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('audio/wav');
    const wav = pcmFromWav(res.rawPayload);
    expect([wav.sampleRate, wav.pcm.length]).toEqual([24000, 960]);
    expect(f.opened[0]).toMatchObject({ voice: 'zh_female_xiaohe_uranus_bigtts', speed: 10 });
    expect(recentUsage(db, 5)).toEqual([expect.objectContaining({
      kind: 'voice', provider: 'doubao', purpose: 'speak', currency: 'CNY', meta: { reply: '你真棒！' },
    })]);
  });

  it('the same text again comes from the cache: no second voice call, no second cost row', async () => {
    const f = fakeVoice();
    const { db, app } = setup(() => f.provider);
    const a = await (await app).inject({ method: 'POST', url: '/api/speak', payload: { text: '让我仔细看看…' } });
    const b = await (await app).inject({ method: 'POST', url: '/api/speak', payload: { text: '让我仔细看看…' } });
    expect(a.headers['x-cache']).toBe('miss');
    expect(b.headers['x-cache']).toBe('hit');
    expect(pcmFromWav(b.rawPayload).pcm.equals(a.rawPayload.subarray(44))).toBe(true);
    expect(b.rawPayload.readUInt32LE(40)).toBe(960);
    expect(f.said).toHaveLength(1);
    expect(recentUsage(db, 5)).toHaveLength(1);
  });

  it('503 naming the missing key', async () => {
    const { app } = setup(() => ({ missing: 'DOUBAO_API_KEY' }));
    const res = await (await app).inject({ method: 'POST', url: '/api/speak', payload: { text: 'hi' } });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ code: 'provider_unavailable', missing: 'DOUBAO_API_KEY' });
  });

  it('400 for empty or very long text; 502 when the voice service fails', async () => {
    const { app } = setup(() => fakeVoice({ fail: 'boom' }).provider);
    expect((await (await app).inject({ method: 'POST', url: '/api/speak', payload: { text: '' } })).statusCode).toBe(400);
    expect((await (await app).inject({ method: 'POST', url: '/api/speak', payload: { text: 'x'.repeat(801) } })).statusCode).toBe(400);
    expect((await (await app).inject({ method: 'POST', url: '/api/speak', payload: { text: 'hi' } })).statusCode).toBe(502);
  });
});
