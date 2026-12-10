import { describe, it, expect } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import type { AppDeps } from '../deps';

const setup = () => {
  const deps: AppDeps = { config: testConfig({}), db: openDb(':memory:'), brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) };
  return buildServer(deps);
};
const att = (right: boolean, question = '8 + 5 =') => ({ source: 'homework', subject: 'math', skill: '进位加法', question, student: right ? '13' : '12', correct: '13', right, err: right ? '' : 'careless', worksheetId: 'w1' });

describe('attempts + summary API', () => {
  it('POST /api/attempts saves; GET /api/summary reflects them', async () => {
    const app = await setup();
    const res = await app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [att(true, '9 + 4 ='), att(false)] } });
    expect(res.json()).toEqual({ saved: 2 });
    const s = (await app.inject({ method: 'GET', url: '/api/summary' })).json();
    expect(s).toMatchObject({ total: 2, accuracy: 0.5, weakest: '进位加法', recentMistakes: [{ question: '8 + 5 =', student: '12' }] });
  });
  it('saves 语文 attempts (subject chinese, D31)', async () => {
    const app = await setup();
    const res = await app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [{ ...att(false, '写“树”'), subject: 'chinese', skill: '写字（笔画笔顺）' }] } });
    expect(res.json()).toEqual({ saved: 1 });
  });
  it('400 on a malformed attempt or more than 50', async () => {
    const app = await setup();
    expect((await app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [{ ...att(true), right: 'yes' }] } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: Array(51).fill(att(true)) } })).statusCode).toBe(400);
  });
});
