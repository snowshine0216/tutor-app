import { rmSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { loadSettings } from './repo';

const makeApp = async () => {
  const config = testConfig();
  const db = openDb(':memory:');
  const brainFor = () => ({ missing: 'DEEPSEEK_API_KEY' });
  const app = await buildServer({ config, db, brainFor, pickBrain: brainFor });
  const close = async () => { await app.close(); db.close(); rmSync(config.dataDir, { recursive: true, force: true }); };
  return { app, db, close };
};

describe('pushToTalk setting route (T176 FLAG)', () => {
  it('defaults true, persists via PUT, rejects non-boolean with 400, keeps features unchanged', async () => {
    const h = await makeApp();
    try {
      const first = (await h.app.inject({ method: 'GET', url: '/api/settings' })).json();
      expect(first.settings.pushToTalk).toBe(true);
      expect(Object.keys(first.features).sort()).toEqual(['figures', 'followup']);

      const off = await h.app.inject({ method: 'PUT', url: '/api/settings', payload: { pushToTalk: false } });
      expect(off.statusCode).toBe(200);
      expect(off.json().settings.pushToTalk).toBe(false);
      expect((await h.app.inject({ method: 'GET', url: '/api/settings' })).json().settings.pushToTalk).toBe(false);

      const bad = await h.app.inject({ method: 'PUT', url: '/api/settings', payload: { pushToTalk: 1 } });
      expect(bad.statusCode).toBe(400);
      expect(bad.json().code).toBe('invalid');
      expect(bad.json().fields.pushToTalk).toBeTruthy();
      expect(loadSettings(h.db).pushToTalk).toBe(false);
    } finally { await h.close(); }
  });

  it('defaults missing or corrupt stored pushToTalk back to true (rollback safe)', async () => {
    const h = await makeApp();
    try {
      h.db.prepare('INSERT OR REPLACE INTO settings (id, json) VALUES (1, ?)').run(JSON.stringify({ speed: 15, extraOldKey: true }));
      const missing = (await h.app.inject({ method: 'GET', url: '/api/settings' })).json();
      expect(missing.settings.pushToTalk).toBe(true);
      expect(missing.settings.speed).toBe(15);

      h.db.prepare('INSERT OR REPLACE INTO settings (id, json) VALUES (1, ?)').run(JSON.stringify({ pushToTalk: 'nope' }));
      expect((await h.app.inject({ method: 'GET', url: '/api/settings' })).json().settings.pushToTalk).toBe(true);
    } finally { await h.close(); }
  });
});
