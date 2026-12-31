import { rmSync } from 'node:fs';
import { expect, it, onTestFinished } from 'vitest';
import { FriendlyError } from '../brain/call';
import { fakeProvider } from '../brain/fake';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { fakeVoice } from '../voice/fake-provider';

const photo = JSON.stringify({
  subject: 'math',
  questions: [{
    sentence: 'There are 13 birds. 5 fly away. How many are left?',
    meaning: '有 13 只鸟，飞走了 5 只，还剩几只？',
    prompt: '你能试试吗？',
    check: { kind: 'arith', expr: '13-5' },
    answer: '8',
    keywords: [{ word: 'fly away', meaning: '飞走' }, { word: 'left', meaning: '剩下' }],
    parts: [
      { id: 'who', text: '有 13 只鸟', from: 'There are 13 birds.' },
      { id: 'happens', text: '飞走了 5 只', from: '5 fly away.' },
      { id: 'asks', text: '还剩几只', from: 'How many are left?' },
    ],
  }],
});

const world = async (brainFor: () => object) => {
  const config = testConfig({});
  const db = openDb(':memory:');
  const voice = fakeVoice();
  const app = await buildServer({ config, db, brainFor: brainFor as never, pickBrain: brainFor as never, voice: () => voice.provider });
  onTestFinished(async () => { await app.close(); db.close(); rmSync(config.dataDir, { recursive: true, force: true }); });
  const post = async (url: string, payload: object) => (await app.inject({ method: 'POST', url, payload })).json();
  const read = () => post('/api/read', { image: 'photo' });
  return { app, post, read };
};

it('holds the meaning on ordinary chat replies and after stop', { meta: { guards: ['R401.18'] } }, async () => {
  const provider = fakeProvider([photo, JSON.stringify({ say: '你好呀！' })]);
  const w = await world(() => ({ provider, effort: 'off' as const }));
  const { id } = await w.read();
  const start = await w.post('/api/read/understand/start', { id, n: 1 });
  const hi = await w.post('/api/read/understand/event', { id, n: 1, session: start.session, event: { type: 'child', text: '你好' } });
  expect(hi).not.toHaveProperty('meaning');
  expect(JSON.stringify(hi)).not.toContain('有 13 只鸟，飞走了 5 只，还剩几只');
  const stopped = await w.post('/api/read/understand/event', { id, n: 1, session: start.session, event: { type: 'stop' } });
  expect(stopped).not.toHaveProperty('meaning');
});

it('starts a talk with key words without creating the brain', { meta: { guards: ['R401.19'] } }, async () => {
  let brains = 0;
  const provider = fakeProvider([photo]);
  const w = await world(() => { brains += 1; return { provider, effort: 'off' as const }; });
  const { id } = await w.read();
  const afterRead = brains;
  const start = await w.post('/api/read/understand/start', { id, n: 1 });
  expect(start).toMatchObject({ kind: 'turn', ended: false });
  expect(brains).toBe(afterRead);
});

it('awaits a missing-key brain error so the route can answer unavailable', { meta: { guards: ['R401.23'] } }, async () => {
  const provider = fakeProvider([photo]);
  let reads = 0;
  const w = await world(() => {
    reads += 1;
    if (reads === 1) return { provider, effort: 'off' as const };
    throw Object.assign(new FriendlyError('provider_unavailable', 'Missing TEST_KEY'), { missing: 'TEST_KEY' });
  });
  const { id } = await w.read();
  const start = await w.post('/api/read/understand/start', { id, n: 1 });
  const failed = await w.app.inject({ method: 'POST', url: '/api/read/understand/event', payload: { id, n: 1, session: start.session, event: { type: 'child', text: '你好' } } });
  expect(failed.statusCode).toBe(503);
});

it('does not apply a late reply after the talk has stopped', { meta: { guards: ['R401.24'] } }, async () => {
  const inner = fakeProvider([photo, JSON.stringify({ say: '你好呀！' })]);
  const provider = { ...inner, complete: async (req: (typeof inner.calls)[0]) => {
    if (!req.images?.length) await new Promise((done) => setTimeout(done, 80));
    return inner.complete(req);
  } };
  const w = await world(() => ({ provider, effort: 'off' as const }));
  const { id } = await w.read();
  const start = await w.post('/api/read/understand/start', { id, n: 1 });
  const pending = w.app.inject({ method: 'POST', url: '/api/read/understand/event', payload: { id, n: 1, session: start.session, event: { type: 'child', text: '你好' } } });
  await new Promise((done) => setTimeout(done, 20));
  const stopped = await w.post('/api/read/understand/event', { id, n: 1, session: start.session, event: { type: 'stop' } });
  const late = (await pending).json();
  expect(stopped.ended).toBe(true);
  expect(late).not.toHaveProperty('meaning');
  expect(late.kind === 'expired' || late.ended).toBe(true);
});
