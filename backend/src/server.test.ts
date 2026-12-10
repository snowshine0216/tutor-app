import { describe, it, expect } from 'vitest';
import { buildServer } from './server';
import { testConfig } from './test-config';
import { openDb } from './store/db';

const deps = (env: Record<string, string> = {}) => ({ config: testConfig(env), db: openDb(':memory:'), brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) });

describe('GET /api/health', () => {
  it('reports ok and provider availability as booleans', async () => {
    const app = await buildServer(deps({ DEEPSEEK_API_KEY: 'sk-secret' }));
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      ok: true,
      providers: {
        deepseek: { available: true },
        qwen: { available: false, missing: 'DASHSCOPE_API_KEY' },
        doubao: { available: false, missing: 'DOUBAO_API_KEY' },
      },
    });
    expect(res.body).not.toContain('sk-secret');
    await app.close();
  });
});
