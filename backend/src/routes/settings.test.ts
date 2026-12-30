import { describe, it, expect } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeProvider } from '../brain/fake';
import { recentUsage } from '../usage/ledger';
import { settingsBrainFor } from '../settings/brain';
import type { AppDeps } from '../deps';
import type { BrainChoice } from '../brain/defaults';

const gradeReply = JSON.stringify({ subject: 'math', title: 't', items: [
  { n: 1, question: '8 + 5 =', student_answer: '13', correct_answer: '13', is_correct: true, check: { kind: 'arith', expr: '8+5' } },
] });

const setup = (env: Record<string, string> = { DEEPSEEK_API_KEY: 'k', DASHSCOPE_API_KEY: 'k' }) => {
  const db = openDb(':memory:');
  const providers = {
    deepseek: fakeProvider([gradeReply], 'deepseek-flash'),
    qwen: { ...fakeProvider([gradeReply], 'qwen3.8-flash'), id: 'qwen' as const },
  };
  const pickBrain = (c: BrainChoice) => ({ provider: providers[c.provider], effort: c.effort });
  const deps: AppDeps = { config: testConfig(env), db, pickBrain, brainFor: settingsBrainFor(db, pickBrain) };
  return { db, app: buildServer(deps) };
};

describe('GET/PUT /api/settings', () => {
  it('GET returns defaults plus the voice list, models with availability and efforts', async () => {
    const { app } = setup({ DEEPSEEK_API_KEY: 'k' });
    const body = (await (await app).inject({ method: 'GET', url: '/api/settings' })).json();
    expect(body.settings.grading).toEqual({ provider: 'qwen', effort: 'low' });
    expect(body.voices).toHaveLength(11);
    expect(body.models[1]).toMatchObject({ id: 'qwen', available: false, missing: 'DASHSCOPE_API_KEY' });
    expect(body.efforts).toEqual(['off', 'low', 'medium', 'high']);
  });
  it('PUT rejects invalid values with field errors (400)', async () => {
    const { app } = setup();
    const res = await (await app).inject({ method: 'PUT', url: '/api/settings', payload: { speed: 999 } });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'invalid', fields: { speed: expect.any(String) } });
  });
  it('changing the grading model changes the provider of the next /api/grade call', async () => {
    const { db, app } = setup();
    const a = await app;
    await a.inject({ method: 'POST', url: '/api/grade', payload: { image: 'AAA' } });
    const put = await a.inject({ method: 'PUT', url: '/api/settings', payload: { grading: { provider: 'deepseek', effort: 'medium' } } });
    expect(put.json().settings.grading).toEqual({ provider: 'deepseek', effort: 'medium' });
    await a.inject({ method: 'POST', url: '/api/grade', payload: { image: 'AAA' } });
    expect(recentUsage(db, 2).map((r) => [r.model, r.effort])).toEqual([['deepseek-flash', 'medium'], ['qwen3.8-flash', 'low']]);
  });
});

describe('POST /api/settings/ping', () => {
  it('makes a tiny call logged as purpose=ping and reports latency and cost', async () => {
    const { db, app } = setup();
    const a = await app;
    const res = await a.inject({ method: 'POST', url: '/api/settings/ping', payload: { provider: 'qwen' } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, model: 'qwen3.8-flash', latencyMs: 1234, currency: 'CNY' });
    expect(recentUsage(db, 1)[0]).toMatchObject({ purpose: 'ping', effort: 'off' });
  });
  it('503 naming the env var when the key is missing', async () => {
    const db = openDb(':memory:');
    const deps: AppDeps = { config: testConfig({}), db, pickBrain: () => ({ missing: 'DASHSCOPE_API_KEY' }), brainFor: () => ({ missing: 'X' }) };
    const res = await (await buildServer(deps)).inject({ method: 'POST', url: '/api/settings/ping', payload: { provider: 'qwen' } });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ missing: 'DASHSCOPE_API_KEY' });
  });
});

const tabs = '/api/html-tabs';
const file = { filename: 'cards.HTML', html: '<p>一</p>' };
it('stores named HTML separately from navigation and preserves identity on replacement', async () => {
  const app = await setup().app;
  const add = await app.inject({ method: 'POST', url: tabs, payload: { ...file, name: '  字卡 ' } });
  expect(add.statusCode).toBe(200);
  const [{ id }] = add.json();
  const url = tabs + '/' + id;
  expect(add.json()).toEqual([{ id, name: '字卡', filename: file.filename }]);
  expect((await app.inject({ method: 'POST', url: tabs, payload: { ...file, name: '字卡' } })).statusCode).toBe(409);
  expect((await app.inject({ method: 'PUT', url, payload: { ...file, html: ' ' } })).statusCode).toBe(400);
  expect((await app.inject(url)).json()).toEqual({ html: file.html });
  expect((await app.inject({ method: 'PUT', url, payload: { ...file, html: '二' } })).json()).toEqual(add.json());
  expect((await app.inject(url)).json()).toEqual({ html: '二' });
  expect((await app.inject({ method: 'DELETE', url })).json()).toEqual([]);
  expect((await app.inject({ method: 'PUT', url, payload: file })).statusCode).toBe(404);
  expect((await app.inject(url)).statusCode).toBe(404);
});

it('rejects malformed HTML tab uploads without changing the list', async () => {
  const app = await setup().app;
  const invalid = [{ name: ' ' }, { name: 'x'.repeat(21) }, { filename: 'a.html.exe' }, { html: '字'.repeat(700000) },
    { html: 'a\0b' }, { html: [] }, { html: null }, { filename: 4 }, { name: '今天' }];
  for (const patch of invalid) {
    const payload = { ...file, name: '字卡', ...patch };
    expect((await app.inject({ method: 'POST', url: tabs, payload })).statusCode).toBe(400);
  }
  expect((await app.inject(tabs)).json()).toEqual([]);
});
