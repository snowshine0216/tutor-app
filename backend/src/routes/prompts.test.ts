import { describe, expect, it } from 'vitest';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';

describe('/api/prompts saved custom worksheet prompts', () => {
  it('lists, creates, updates, validates, and deletes saved prompts', async () => {
    const db = openDb(':memory:');
    const app = await buildServer({ db, config: testConfig({}), pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ missing: 'X' }) });
    try {
      expect((await app.inject('/api/prompts')).json()).toEqual({ prompts: [] });
      expect((await app.inject({ method: 'POST', url: '/api/prompts', payload: { name: '', prompt: 'x' } })).statusCode).toBe(400);

      const created = await app.inject({
        method: 'POST', url: '/api/prompts',
        payload: { name: '英语常考', prompt: '每题给三个选项，句子短一点。', subject: 'english' },
      });
      expect(created.statusCode).toBe(200);
      const item = created.json();
      expect(item).toMatchObject({ name: '英语常考', prompt: '每题给三个选项，句子短一点。', subject: 'english' });

      const updated = await app.inject({
        method: 'POST', url: '/api/prompts',
        payload: { id: item.id, name: '英语常考2', prompt: '控制在一行内。', subject: 'english' },
      });
      expect(updated.statusCode).toBe(200);
      expect((await app.inject('/api/prompts')).json().prompts).toMatchObject([{ id: item.id, name: '英语常考2', prompt: '控制在一行内。' }]);

      expect((await app.inject({ method: 'DELETE', url: `/api/prompts/${item.id}` })).statusCode).toBe(200);
      expect((await app.inject({ method: 'DELETE', url: `/api/prompts/${item.id}` })).statusCode).toBe(404);
      expect((await app.inject('/api/prompts')).json()).toEqual({ prompts: [] });
    } finally {
      await app.close();
      db.close();
    }
  });
});
