import { describe, it, expect } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { recordUsage } from '../usage/ledger';
import type { AppDeps } from '../deps';

const setup = () => {
  const db = openDb(':memory:');
  const deps: AppDeps = { config: testConfig({}), db, brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) };
  [0.001, 0.002, 0.004].forEach((cost, i) =>
    recordUsage(db, { ts: Date.now() - i * 1000, kind: 'brain', provider: 'deepseek', model: 'deepseek-flash', purpose: 'grade', cost, currency: 'USD', ok: true }));
  return buildServer(deps);
};

describe('usage API', () => {
  it('GET /api/usage/summary totals equal the row sums', async () => {
    const res = await (await setup()).inject({ method: 'GET', url: '/api/usage/summary?period=today' });
    expect(res.statusCode).toBe(200);
    expect(res.json().child.calls).toBe(3);
    expect(res.json().child.usd).toBeCloseTo(0.007, 10);
    expect(res.json().fx).toBe(7.1);
  });
  it('400 for an unknown period', async () => {
    expect((await (await setup()).inject({ method: 'GET', url: '/api/usage/summary?period=year' })).statusCode).toBe(400);
  });
  it('GET /api/usage/recent returns newest first, limited', async () => {
    const rows = (await (await setup()).inject({ method: 'GET', url: '/api/usage/recent?limit=2' })).json().rows;
    expect(rows.map((r: { cost: number }) => r.cost)).toEqual([0.001, 0.002]);
  });
});
