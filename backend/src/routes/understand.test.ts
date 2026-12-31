import { rmSync } from 'node:fs';
import { expect, it, onTestFinished } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { recentUsage } from '../usage/ledger';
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
      { id: 'who', text: '有 13 只鸟' },
      { id: 'happens', text: '飞走了 5 只' },
      { id: 'asks', text: '还剩几只' },
    ],
  }],
});

const world = async (replies: string[] = []) => {
  const config = testConfig({});
  const db = openDb(':memory:');
  const provider = fakeProvider([photo, ...replies]);
  const voice = fakeVoice();
  const brainFor = () => ({ provider, effort: 'off' as const });
  const app = await buildServer({ config, db, brainFor, pickBrain: brainFor, voice: () => voice.provider });
  onTestFinished(async () => { await app.close(); db.close(); rmSync(config.dataDir, { recursive: true, force: true }); });
  const post = async (url: string, payload: object) => (await app.inject({ method: 'POST', url, payload })).json();
  const read = () => post('/api/read', { image: 'photo' });
  return { app, db, provider, post, read };
};

it('starts only from a tap request, with the follow-up switch off, and holds the meaning', { meta: { guards: ['R400.32'] } }, async () => {
  const w = await world();
  const lesson = await w.read();
  expect(JSON.stringify(lesson)).not.toContain('有 13 只鸟，飞走了 5 只');
  expect(lesson.questions[0]).not.toHaveProperty('meaning');
  const start = await w.post('/api/read/understand/start', { id: lesson.id, n: 1 });
  expect(start).toMatchObject({ kind: 'turn', ended: false });
  expect(start.session).toEqual(expect.any(String));
  expect(JSON.stringify(start)).not.toContain('有 13 只鸟，飞走了 5 只，还剩几只');
  expect(start).not.toHaveProperty('meaning');
  expect(start.lines.map((l: { text: string }) => l.text).join(' ')).toMatch(/fly away/);
});

it('gives a friendly expired reply when the reading is gone', { meta: { guards: ['R400.33'] } }, async () => {
  const w = await world();
  const gone = await w.app.inject({ method: 'POST', url: '/api/read/understand/start', payload: { id: '00000000-0000-4000-8000-000000000000', n: 1 } });
  expect(gone.statusCode).toBe(200);
  expect(gone.json()).toMatchObject({ kind: 'expired', message: expect.stringMatching(/过期|再拍|重新/) });
});

it('answers free chat messages and gives the whole meaning on request', { meta: { guards: ['R400.34'] } }, async () => {
  const w = await world([
    JSON.stringify({ say: '你好呀，有什么不明白？' }),
    JSON.stringify({ say: '就是问最后还有几只鸟。' }),
  ]);
  const { id } = await w.read();
  const start = await w.post('/api/read/understand/start', { id, n: 1 });
  const hi = await w.post('/api/read/understand/event', { id, n: 1, session: start.session, event: { type: 'child', text: '你好' } });
  expect(hi.lines[0].text).toBe('你好呀，有什么不明白？');
  expect(hi).not.toHaveProperty('meaning');
  const whole = await w.post('/api/read/understand/event', { id, n: 1, session: start.session, event: { type: 'child', text: '这整句话是什么意思' } });
  expect(whole.meaning).toBe('有 13 只鸟，飞走了 5 只，还剩几只？');
  expect(whole.lines[0].text).toContain('有 13 只鸟，飞走了 5 只，还剩几只？');
  expect(recentUsage(w.db, 10).some((r) => r.purpose === 'read-understand')).toBe(true);
});

it('accepts retry event after a failed chat call', async () => {
  const w = await world(['not json', JSON.stringify({ say: 'fly away 就是飞走。' })]);
  const { id } = await w.read();
  const start = await w.post('/api/read/understand/start', { id, n: 1 });
  const failed = await w.post('/api/read/understand/event', { id, n: 1, session: start.session, event: { type: 'child', text: 'fly away 什么意思' } });
  expect(failed.failed).toBe(true);
  const retried = await w.post('/api/read/understand/event', { id, n: 1, session: start.session, event: { type: 'retry' } });
  expect(retried.failed).toBeFalsy();
  expect(retried.lines[0].text).toBe('fly away 就是飞走。');
});

it('does not start a session from a GET or from opening the photo', { meta: { guards: ['R400.35'] } }, async () => {
  const w = await world();
  const { id } = await w.read();
  const get = await w.app.inject({ method: 'GET', url: `/api/read/understand/start?id=${id}&n=1` });
  expect(get.statusCode).toBeGreaterThanOrEqual(400);
  const event = await w.post('/api/read/understand/event', { id, n: 1, event: { type: 'repeat' } });
  expect(event).toMatchObject({ kind: 'expired' });
});

const framesOf = async (app: Awaited<ReturnType<typeof world>>['app'], url: string) => {
  const frames: unknown[] = [];
  const socket = await app.injectWS(url, { headers: { host: 'localhost' } }, {
    onInit: (ws) => ws.on('message', (data, binary) => frames.push(binary ? data : JSON.parse(data.toString()))),
  });
  onTestFinished(() => socket.terminate());
  return frames;
};

it('opens the microphone only for a live session after a tap start', { meta: { guards: ['R400.39'] } }, async () => {
  const w = await world();
  const { id } = await w.read();
  const early = await framesOf(w.app, `/ws/read-understand?id=${id}&n=1&session=00000000-0000-4000-8000-000000000000`);
  await expect.poll(() => early).toEqual([{ type: 'closed' }]);
  const start = await w.post('/api/read/understand/start', { id, n: 1 });
  const frames = await framesOf(w.app, `/ws/read-understand?id=${id}&n=1&session=${start.session}`);
  await expect.poll(() => frames[0]).toEqual({ type: 'ready' });
});
