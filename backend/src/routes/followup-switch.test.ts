import { rmSync } from 'node:fs';
import { expect, it, onTestFinished, vi } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { recentUsage } from '../usage/ledger';
import { fakeVoice } from '../voice/fake-provider';
import { lesson } from './learning-support';

const world = async (enabled?: string) => {
  const config = testConfig({ TUTOR_FOLLOWUP_ENABLED: enabled });
  const db = openDb(':memory:');
  const provider = fakeProvider([JSON.stringify(lesson), '{"reply":"试一试。"}']);
  const brainFor = vi.fn(() => ({ provider, effort: 'off' as const }));
  const fake = fakeVoice();
  const voice = vi.fn(() => fake.provider);
  const app = await buildServer({ config, db, brainFor, pickBrain: brainFor, voice });
  onTestFinished(async () => { await app.close(); db.close(); rmSync(config.dataDir, { recursive: true, force: true }); });
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  return { app, db, brainFor, voice, fake, post };
};

it('reports the follow-up switch alongside figures in GET /api/settings', { meta: { guards: ['R368.2'] } }, async () => {
  const off = await world();
  expect((await off.app.inject('/api/settings')).json().features).toEqual({ figures: false, followup: false });
  const on = await world('TRUE');
  expect((await on.app.inject('/api/settings')).json().features).toEqual({ figures: false, followup: true });
});

it('refuses a typed follow-up before validation or lesson lookup and records nothing', { meta: { guards: ['R368.3'] } }, async () => {
  const { post, db, brainFor } = await world();
  const { id } = (await post('/api/read', { image: 'photo' })).json();
  expect(id).toEqual(expect.any(String));
  const before = recentUsage(db, 10);
  brainFor.mockClear();
  for (const payload of [{}, { id: 'expired', question: '帮帮我' }, { id, n: 1, question: '帮帮我' }]) {
    const res = await post('/api/read/ask', payload);
    expect([res.statusCode, res.json()]).toEqual([403, { code: 'followup_off' }]);
  }
  expect(brainFor).not.toHaveBeenCalled();
  expect(recentUsage(db, 10)).toEqual(before);
  expect(db.prepare('SELECT id FROM attempts').all()).toEqual([]);
});

type App = Awaited<ReturnType<typeof buildServer>>;
const lookupProbe = 'followup-conversation-lookup-probe';
const conversationReads = async (request: () => Promise<unknown>) => {
  const get = vi.spyOn(Map.prototype, 'get');
  try {
    await request();
    return get.mock.calls.filter(([key]) => key === lookupProbe);
  } finally { get.mockRestore(); }
};

it('does not look up the typed conversation with follow-up off', { meta: { guards: ['R368.13'] } }, async () => {
  const { post } = await world();
  expect(await conversationReads(() => post('/api/read/ask', { id: lookupProbe, question: '怎么做' }))).toEqual([]);
});

const firstVoiceFrame = async (app: App, path: string) => {
  const receive = vi.fn<(frame: Buffer) => void>();
  await app.ready();
  const socket = await app.injectWS(path, { headers: { host: 'localhost' } }, {
    onInit: (ws) => ws.on('message', (data) => { receive(Buffer.from(data as Buffer)); }),
  });
  try {
    await expect.poll(() => receive.mock.calls.map(([frame]) => JSON.parse(frame.toString()))).toEqual([
      { type: 'error', code: 'followup_off', message: '先把作业写完，再来检查吧。' },
    ]);
    await expect.poll(() => socket.readyState).toBe(socket.CLOSED);
  } finally { socket.terminate(); }
};

it('does not look up the voice conversation with follow-up off', { meta: { guards: ['R368.14'] } }, async () => {
  const { app } = await world();
  expect(await conversationReads(() => firstVoiceFrame(app, `/ws/voice?reading=${lookupProbe}`))).toEqual([]);
});

it('refuses Talk and reading sockets before lookup or provider creation', { meta: { guards: ['R368.4'] } }, async () => {
  const { app, db, voice, brainFor, fake } = await world();
  await firstVoiceFrame(app, '/ws/voice');
  await firstVoiceFrame(app, '/ws/voice?reading=expired&q=1&auto=1');
  expect(voice).not.toHaveBeenCalled();
  expect(fake.opened).toEqual([]);
  expect(brainFor).not.toHaveBeenCalled();
  expect(recentUsage(db, 10)).toEqual([]);
  expect(db.prepare('SELECT id FROM attempts').all()).toEqual([]);
});
