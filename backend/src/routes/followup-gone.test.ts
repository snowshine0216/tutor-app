import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished, vi } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { buildServer, type ServerOptions } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { recentUsage } from '../usage/ledger';
import { fakeVoice } from '../voice/fake-provider';
import { lesson } from './learning-support';

const world = async (env: Record<string, string | undefined> = {}, opts: ServerOptions = {}) => {
  const config = testConfig(env);
  const db = openDb(':memory:');
  const provider = fakeProvider([JSON.stringify(lesson), '{"reply":"先想一想？"}']);
  const brainFor = vi.fn(() => ({ provider, effort: 'off' as const }));
  const fake = fakeVoice();
  const voice = vi.fn(() => fake.provider);
  const app = await buildServer({ config, db, brainFor, pickBrain: brainFor, voice }, opts);
  onTestFinished(async () => { await app.close(); db.close(); rmSync(config.dataDir, { recursive: true, force: true }); });
  return { app, db, brainFor, voice, fake };
};

const modes: readonly [string, Record<string, string | undefined>][] = [
  ['without TUTOR_FOLLOWUP_ENABLED', { TUTOR_FOLLOWUP_ENABLED: undefined }],
  ['with TUTOR_FOLLOWUP_ENABLED=1', { TUTOR_FOLLOWUP_ENABLED: '1' }],
];

it.each(modes)('POST /api/read/ask is 404 and starts no model call %s', { meta: { guards: ['R408.1'], cases: [
  'POST /api/read/ask is 404 and starts no model call without TUTOR_FOLLOWUP_ENABLED',
  'POST /api/read/ask is 404 and starts no model call with TUTOR_FOLLOWUP_ENABLED=1',
] } }, async (_label, env) => {
  const { app, db, brainFor } = await world(env);
  const read = await app.inject({ method: 'POST', url: '/api/read', payload: { image: 'photo' } });
  const { id } = read.json() as { id: string };
  const before = recentUsage(db, 10);
  brainFor.mockClear();
  const res = await app.inject({ method: 'POST', url: '/api/read/ask', payload: { id, n: 1, question: '怎么做？' } });
  expect(res.statusCode).toBe(404);
  expect(brainFor).not.toHaveBeenCalled();
  expect(recentUsage(db, 10)).toEqual(before);
});

const tryVoiceSocket = async (app: Awaited<ReturnType<typeof buildServer>>, path: string) => {
  await app.ready();
  try {
    const ws = await app.injectWS(path, { headers: { host: 'localhost' } });
    ws.terminate();
    return { refused: false, status: 'opened' };
  } catch (e) {
    return { refused: true, status: (e as Error).message };
  }
};

it.each(modes)('websocket /ws/voice is refused and opens no voice session %s', { meta: { guards: ['R408.2'], cases: [
  'websocket /ws/voice is refused and opens no voice session without TUTOR_FOLLOWUP_ENABLED',
  'websocket /ws/voice is refused and opens no voice session with TUTOR_FOLLOWUP_ENABLED=1',
] } }, async (_label, env) => {
  const { app, voice, fake } = await world(env);
  const talk = await tryVoiceSocket(app, '/ws/voice');
  const reading = await tryVoiceSocket(app, '/ws/voice?reading=expired&q=1&auto=1');
  expect(talk).toMatchObject({ refused: true, status: expect.stringMatching(/404/) });
  expect(reading).toMatchObject({ refused: true, status: expect.stringMatching(/404/) });
  expect(voice).not.toHaveBeenCalled();
  expect(fake.opened).toEqual([]);
});

const builtPage = () => {
  const webRoot = mkdtempSync(join(tmpdir(), 'tutor-web-'));
  writeFileSync(join(webRoot, 'index.html'), '<title>喵老师</title>');
  onTestFinished(() => rmSync(webRoot, { recursive: true, force: true }));
  return { serveWeb: true, webRoot };
};

it('websocket /ws/voice is 404 too when the server also serves the built page', { meta: { guards: ['R408.8'] } }, async () => {
  const { app, voice, fake } = await world({}, builtPage());
  for (const path of ['/ws/voice', '/ws/voice?reading=expired&q=1&auto=1']) {
    expect(await tryVoiceSocket(app, path)).toMatchObject({ refused: true, status: expect.stringMatching(/404/) });
  }
  expect((await app.inject('/talk')).body).toContain('喵老师');
  const live = await app.injectWS('/ws/read-understand?id=none&n=1', { headers: { host: 'localhost' } });
  live.terminate();
  expect(voice).not.toHaveBeenCalled();
  expect(fake.opened).toEqual([]);
});

it.each(modes)('GET /api/settings has no features.followup %s', { meta: { guards: ['R408.3'], cases: [
  'GET /api/settings has no features.followup without TUTOR_FOLLOWUP_ENABLED',
  'GET /api/settings has no features.followup with TUTOR_FOLLOWUP_ENABLED=1',
] } }, async (_label, env) => {
  const { app } = await world(env);
  const body = (await app.inject('/api/settings')).json() as { features?: Record<string, unknown> };
  expect(body.features).not.toHaveProperty('followup');
});
