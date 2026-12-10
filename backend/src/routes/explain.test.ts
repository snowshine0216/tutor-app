import { describe, it, expect } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeProvider } from '../brain/fake';
import { recentUsage } from '../usage/ledger';

const setup = (provider: ReturnType<typeof fakeProvider> | null) => {
  const db = openDb(':memory:');
  const slots: string[] = [];
  const app = buildServer({
    config: testConfig({}), db, pickBrain: () => ({ missing: 'X' }),
    brainFor: (slot) => { slots.push(slot); return provider ? { provider, effort: 'off' } : { missing: 'DEEPSEEK_API_KEY' }; },
  });
  return { db, app, slots };
};
const payload = { worksheetId: 'w1', subject: 'math', items: [{ question: '8 + 5 =', student: '12', correct: '13' }] };

describe('POST /api/explain', () => {
  it('explains with the practice & explanations model and logs the call', async () => {
    const { db, app, slots } = setup(fakeProvider([JSON.stringify({ items: [{ i: 0, explain_zh: '凑十', hint_zh: '先凑十' }] })]));
    const res = await (await app).inject({ method: 'POST', url: '/api/explain', payload });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ items: [{ explain_zh: '凑十', hint_zh: '先凑十' }] });
    expect(slots).toEqual(['practice']);
    expect(recentUsage(db, 5)[0]).toMatchObject({ purpose: 'explain', ref: 'w1' });
  });
  it('accepts 语文 (subject chinese, D31)', async () => {
    const { app } = setup(fakeProvider([JSON.stringify({ items: [{ i: 0, explain_zh: '木字旁' }] })]));
    const res = await (await app).inject({ method: 'POST', url: '/api/explain', payload: { ...payload, subject: 'chinese', items: [{ question: '写“树”', student: '村', correct: '树' }] } });
    expect(res.statusCode).toBe(200);
  });
  it('400 on an empty list', async () => {
    const { app } = setup(fakeProvider(['{}']));
    const res = await (await app).inject({ method: 'POST', url: '/api/explain', payload: { ...payload, items: [] } });
    expect(res.statusCode).toBe(400);
  });
  it('503 naming the env variable when the model has no key', async () => {
    const { app } = setup(null);
    const res = await (await app).inject({ method: 'POST', url: '/api/explain', payload });
    expect(res.json()).toMatchObject({ code: 'provider_unavailable', missing: 'DEEPSEEK_API_KEY' });
  });
});
