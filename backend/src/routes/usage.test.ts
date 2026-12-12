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

describe('GET /api/usage/calls and /api/usage/facets (D34)', () => {
  it('pages with total and filters', async () => {
    const app = await setup();
    const p = (await app.inject({ method: 'GET', url: '/api/usage/calls?page=2&size=2' })).json();
    expect(p).toMatchObject({ total: 3, page: 2, size: 2 });
    expect(p.rows.map((r: { cost: number }) => r.cost)).toEqual([0.004]);
    expect((await app.inject({ method: 'GET', url: '/api/usage/calls?purpose=practice' })).json().total).toBe(0);
    expect((await app.inject({ method: 'GET', url: '/api/usage/calls?ok=true&model=deepseek-flash&kind=brain' })).json().total).toBe(3);
  });
  it('400 on a bad page, size, day or kind', async () => {
    const app = await setup();
    for (const q of ['page=0', 'size=500', 'from=12/10', 'kind=fax', 'ok=maybe']) {
      expect((await app.inject({ method: 'GET', url: `/api/usage/calls?${q}` })).statusCode).toBe(400);
    }
  });
  it('facets list the models and purposes for the filter menus', async () => {
    expect((await (await setup()).inject({ method: 'GET', url: '/api/usage/facets' })).json()).toEqual({ models: ['deepseek-flash'], purposes: ['grade'] });
  });
});

it('can filter the cost ledger by optional video demonstrations', async () => {
  const app = await setup();
  expect((await app.inject('/api/usage/calls?kind=video')).json()).toMatchObject({ total: 0 });
  await app.close();
});
