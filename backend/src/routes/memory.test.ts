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
  it('GET /api/attempts pages and filters the history; GET /api/summary takes the same day/subject filter (D34)', async () => {
    const app = await setup();
    await app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [att(true, '9 + 4 ='), att(false), { ...att(false, '写“树”'), subject: 'chinese', worksheetId: 'w2' }] } });
    const h = (await app.inject({ method: 'GET', url: '/api/attempts?result=wrong&size=1' })).json();
    expect(h).toMatchObject({ total: 2, page: 1, size: 1 });
    expect(h.rows).toHaveLength(1);
    expect((await app.inject({ method: 'GET', url: '/api/attempts?subject=chinese' })).json().total).toBe(1);
    expect((await app.inject({ method: 'GET', url: '/api/summary?subject=math' })).json().total).toBe(2);
  });
  it('400 on bad history filters', async () => {
    const app = await setup();
    for (const q of ['page=0', 'size=101', 'from=yesterday', 'result=maybe', 'subject=art', 'variant=unknown']) {
      expect((await app.inject({ method: 'GET', url: `/api/attempts?${q}` })).statusCode).toBe(400);
    }
    expect((await app.inject({ method: 'GET', url: '/api/summary?from=x' })).statusCode).toBe(400);
  });
  it('filters a transfer subtype through the API while preserving the broad skill', async () => {
    const app = await setup();
    const question = '小明给小红3个后两人一样多，原来相差多少个？';
    await app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [{ ...att(false, question), skill: '移多补少' }, { ...att(false, '小明有10个，小红有4个，给几个两人一样多？'), skill: '移多补少' }] } });
    const response = await app.inject({ method: 'GET', url: `/api/attempts?variant=${encodeURIComponent('求原来相差')}&size=1` });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ total: 1, rows: [{ question, skill: '移多补少' }] });
  });
});
