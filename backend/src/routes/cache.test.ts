import { describe, it, expect } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeProvider } from '../brain/fake';
import { settingsBrainFor } from '../settings/brain';
import type { AppDeps } from '../deps';

const reply = JSON.stringify({ subject: 'math', title: 't', items: [
  { n: 1, question: '8 + 5 =', student_answer: '13', correct_answer: '13', is_correct: true, check: { kind: 'arith', expr: '8+5' } },
] });

const setup = () => {
  const db = openDb(':memory:');
  const provider = { ...fakeProvider([reply], 'qwen3.8-flash'), id: 'qwen' as const };
  const pick = () => ({ provider, effort: 'low' as const });
  const deps: AppDeps = { config: testConfig({}), db, pickBrain: pick, brainFor: settingsBrainFor(db, pick) };
  return { provider, app: buildServer(deps) };
};
const grade = (a: Awaited<ReturnType<typeof setup>['app']>) =>
  a.inject({ method: 'POST', url: '/api/grade', payload: { image: 'AAA' } }).then((r) => r.json());

describe('grading cache via settings', () => {
  it('off by default: every grade calls the model', async () => {
    const { provider, app } = setup();
    const a = await app;
    await grade(a); await grade(a);
    expect(provider.calls).toHaveLength(2);
  });
  it('when enabled, the same photo is served from the cache; stats count it; DELETE clears it (hot, no restart)', async () => {
    const { provider, app } = setup();
    const a = await app;
    await a.inject({ method: 'PUT', url: '/api/settings', payload: { cacheGrading: true } });
    const [r1, r2] = [await grade(a), await grade(a)];
    expect([r1.cached, r2.cached]).toEqual([false, true]);
    expect(provider.calls).toHaveLength(1);
    expect((await a.inject({ method: 'GET', url: '/api/cache' })).json()).toMatchObject({ entries: 1, hits: 1 });
    expect((await a.inject({ method: 'DELETE', url: '/api/cache' })).json()).toEqual({ removed: 1 });
    await grade(a);
    expect(provider.calls).toHaveLength(2);
  });
});
