import Fastify from 'fastify';
import { afterEach, expect, it } from 'vitest';
import { videoRoutes } from './video';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { recentUsage } from '../usage/ledger';
import { saveSettings } from '../settings/repo';
import { DEFAULT_SETTINGS } from '../settings/schema';

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => { await Promise.all(cleanups.splice(0).map(close => close())); });
const setup = (replies: unknown[], configured = true, videoDemos = true) => {
  const app = Fastify();
  const db = openDb(':memory:');
  saveSettings(db, { ...DEFAULT_SETTINGS, videoDemos });
  const config = testConfig(configured ? { DASHSCOPE_API_KEY: 'fake-key', HAPPY_WAN_WORKSPACE_ID: 'test-workspace' } : {});
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetcher: typeof fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const next = replies.shift();
    if (next instanceof Error) throw next;
    return Response.json(next);
  };
  videoRoutes(app, { config, db, brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) }, fetcher);
  cleanups.push(async () => { await app.close(); db.close(); });
  return { app, calls, config, db };
};
const pending = { output: { task_id: 'task-1', task_status: 'PENDING' } };
const generate = (app: ReturnType<typeof Fastify>, topic = '把两堆积木摆得一样多') =>
  app.inject({ method: 'POST', url: '/api/video', payload: { topic } });

it('B2 (R53): with 视频小演示 off nothing is generated and the status says so', { meta: { guards: ['R53.1'] } }, async () => {
  const h = setup([pending], true, false);
  expect((await h.app.inject('/api/video/status')).json()).toMatchObject({ available: true, enabled: false });
  expect((await generate(h.app)).statusCode).toBe(403);
  expect(h.calls).toEqual([]);
  expect((await setup([], true, true).app.inject('/api/video/status')).json()).toMatchObject({ enabled: true });
});

it('needs configuration without making a provider call and rejects empty topics', async () => {
  const h = setup([], false);
  expect((await h.app.inject('/api/video/status')).json()).toMatchObject({ available: false, missing: 'DASHSCOPE_API_KEY' });
  expect((await generate(h.app)).statusCode).toBe(503);
  expect((await generate(h.app, ' ')).statusCode).toBe(400);
  expect(h.calls).toEqual([]);
});

it('creates one explicit 5s 480P task, caches repeated requests and records its estimate', async () => {
  const h = setup([pending]);
  expect((await generate(h.app)).json()).toMatchObject({ taskId: 'task-1', status: 'PENDING', estimateCny: 1.5 });
  await generate(h.app);
  expect(h.calls).toHaveLength(1);
  expect(h.calls[0].url).toBe('https://test-workspace.cn-beijing.maas.aliyuncs.com/api/v1/services/aigc/video-generation/video-synthesis');
  expect(h.calls[0].init?.headers).toMatchObject({ 'X-DashScope-Async': 'enable', Authorization: 'Bearer fake-key' });
  const body = JSON.parse(String(h.calls[0].init?.body));
  expect(body).toMatchObject({ model: 'happywan', parameters: { reference_task_type: 'auto', resolution: '480P', duration: 5, audio: true } });
  expect(body.input.prompt).toContain('等孩子回应');
  expect(body.input.media).toBeUndefined();
  expect(recentUsage(h.db, 5)[0]).toMatchObject({
    kind: 'video', model: 'happywan', cost: 1.5, currency: 'CNY',
    meta: { estimated: true, prompt: expect.stringContaining('等孩子回应') },
  });
});

it('polls only known tasks, returns safe video URLs and persists them across registration', async () => {
  const h = setup([pending, { output: { task_id: 'task-1', task_status: 'SUCCEEDED', video_url: 'https://video.example/clip.mp4' } }]);
  await generate(h.app);
  expect((await h.app.inject('/api/video/not-owned')).statusCode).toBe(404);
  expect((await h.app.inject('/api/video/task-1')).json()).toMatchObject({ status: 'SUCCEEDED', url: 'https://video.example/clip.mp4' });
  const app = Fastify();
  videoRoutes(app, { config: h.config, db: h.db, brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) }, async () => { throw new Error('must use cache'); });
  expect((await app.inject('/api/video/task-1')).json()).toMatchObject({ status: 'SUCCEEDED' });
  await app.close();
});

it('does not leak provider failures or unsafe video URLs', async () => {
  const h = setup([new Error('fake-key vendor details'), pending, { output: { task_status: 'SUCCEEDED', video_url: 'javascript:alert(1)' } }]);
  const failed = await generate(h.app);
  expect(failed.statusCode).toBe(502);
  expect(failed.body).not.toContain('fake-key');
  await generate(h.app);
  expect((await h.app.inject('/api/video/task-1')).statusCode).toBe(502);
});

it('shares simultaneous submissions and does not automatically retry failed generation', async () => {
  const h = setup([pending, { output: { task_id: 'task-1', task_status: 'FAILED' } }]);
  const replies = await Promise.all([generate(h.app), generate(h.app)]);
  expect(replies.map(r => r.json().taskId)).toEqual(['task-1', 'task-1']);
  expect(h.calls).toHaveLength(1);
  expect((await h.app.inject('/api/video/task-1')).json()).toMatchObject({ status: 'FAILED' });
  expect((await h.app.inject('/api/video/task-1')).json()).toMatchObject({ status: 'FAILED' });
  expect(h.calls).toHaveLength(2);
  expect((await h.app.inject({ method: 'POST', url: '/api/video', payload: { topic: 'x'.repeat(601) } })).statusCode).toBe(400);
});
