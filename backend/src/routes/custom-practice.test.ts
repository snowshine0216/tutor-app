import { it, expect } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeVoice } from '../voice/fake-provider';
import { fakeProvider } from '../brain/fake';

it('rejects malformed worksheet settings and unknown knowledge before any model call', async () => {
  const db = openDb(':memory:');
  const provider = fakeProvider([]);
  const voice = fakeVoice();
  const app = await buildServer({ db, voice: () => voice.provider, config: testConfig({}), pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ provider, effort: 'off' }) });
  try {
    for (const settings of [{ count: 0 }, { count: 51 }, { count: 1.5 }, { knowledgeIds: [] }, { knowledgeIds: [999] }, { knowledgeId: 999 }, { knowledgeIds: [-1] }, { difficulty: 'impossible' }, { requirements: 'a'.repeat(5001) }]) {
      const reply = await app.inject({ method: 'POST', url: '/api/practice', payload: { subject: 'math', skill: '综合练习', ...settings } });
      expect(reply.statusCode, JSON.stringify(settings).slice(0, 120)).toBe(400);
    }
    expect(provider.calls).toHaveLength(0);
  } finally { await app.close(); db.close(); }
});
