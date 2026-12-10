import { describe, it, expect } from 'vitest';
import { buildServer } from '../server';
import { loadConfig } from '../config';
import { openDb } from '../store/db';
import { fakeProvider } from '../brain/fake';
import { recentUsage } from '../usage/ledger';
import { listLabRuns } from '../lab/store';
import type { AppDeps } from '../deps';

const reply = (answer: string) => JSON.stringify({ subject: 'math', title: '比大小', items: [
  { n: 1, question: '9 ○ 6+4', student_answer: answer, correct_answer: '<', is_correct: true, check: { kind: 'compare', left: '9', right: '6+4' } },
] });

const setup = () => {
  const db = openDb(':memory:');
  const providers = { deepseek: fakeProvider([reply('>')]), qwen: fakeProvider([reply('<')], 'qwen3.8-flash') };
  const deps: AppDeps = {
    config: loadConfig({ DEEPSEEK_API_KEY: 'k' }), db,
    brainFor: () => ({ missing: 'X' }),
    pickBrain: (c) => ({ provider: providers[c.provider], effort: c.effort }),
  };
  return { db, app: buildServer(deps) };
};
const runs = [{ provider: 'deepseek', effort: 'off' }, { provider: 'qwen', effort: 'low' }];

describe('POST /api/lab/run', () => {
  it('returns one column per model with disagreements flagged, logs lab usage and saves the runs', async () => {
    const { db, app } = setup();
    const res = await (await app).inject({ method: 'POST', url: '/api/lab/run', payload: { image: 'AAA', mime: 'image/jpeg', runs } });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.columns.map((c: { model: string }) => c.model)).toEqual(['deepseek-flash', 'qwen3.8-flash']);
    expect(body.columns[0].items[0]).toMatchObject({ student_answer: '>', is_correct: false, verified: true });
    expect(body.disagree).toEqual([1]);
    expect(recentUsage(db, 10).map((r) => r.purpose)).toEqual(['lab', 'lab']);
    expect(listLabRuns(db, { runId: body.runId })).toHaveLength(2);
  });
  it('400 with no runs or an unknown model', async () => {
    const { app } = setup();
    const a = await (await app).inject({ method: 'POST', url: '/api/lab/run', payload: { image: 'AAA', runs: [] } });
    const b = await (await app).inject({ method: 'POST', url: '/api/lab/run', payload: { image: 'AAA', runs: [{ provider: 'claude', effort: 'off' }] } });
    expect([a.statusCode, b.statusCode]).toEqual([400, 400]);
  });
});

describe('GET /api/brain/models', () => {
  it('lists both models with availability, the missing env var and the effort levels', async () => {
    const { app } = setup();
    const res = await (await app).inject({ method: 'GET', url: '/api/brain/models' });
    expect(res.json()).toEqual({
      efforts: ['off', 'low', 'medium', 'high'],
      models: [
        { id: 'deepseek', model: 'deepseek-flash', label: 'DeepSeek Flash', available: true },
        { id: 'qwen', model: 'qwen3.8-flash', label: 'Qwen 3.8 Flash', available: false, missing: 'DASHSCOPE_API_KEY' },
      ],
    });
  });
});
