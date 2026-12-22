import { describe, it, expect } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeProvider } from '../brain/fake';
import type { AppDeps } from '../deps';

const reply = JSON.stringify({ items: [1, 2, 3, 4, 5, 6].map((l) => ({
  level: l, q_zh: l % 3 === 1 ? `9 + ${l} = ?` : l % 3 === 2 ? `□ + 1 = ${10 + l}` : `小猫有9条鱼，又得到${l}条，一共有几条？`, q_en: '', answer: String(9 + l), check: { kind: 'arith', expr: `9+${l}` }, choices: [],
})) });

const setup = (provider: ReturnType<typeof fakeProvider> | null) => {
  const deps: AppDeps = {
    config: testConfig({}), db: openDb(':memory:'),
    brainFor: (slot) => (provider && slot === 'practice' ? { provider, effort: 'off' } : { missing: 'DEEPSEEK_API_KEY' }),
    pickBrain: () => ({ missing: 'X' }),
  };
  return buildServer(deps);
};

describe('POST /api/practice', () => {
  it('uses the practice slot and returns calculator-checked items', async () => {
    const res = await (await setup(fakeProvider([reply]))).inject({ method: 'POST', url: '/api/practice', payload: { subject: 'math', skill: '20以内的进位加法' } });
    expect(res.statusCode).toBe(200);
    expect(res.json().items.map((i: { answer: string }) => i.answer)).toEqual(['10', '11', '12', '13', '14', '15']);
  });
  it('400 without a skill; 422 when too few items come back; 503 when the key is missing', async () => {
    expect((await (await setup(fakeProvider([reply]))).inject({ method: 'POST', url: '/api/practice', payload: { subject: 'math' } })).statusCode).toBe(400);
    const few = JSON.stringify({ items: [] });
    expect((await (await setup(fakeProvider([few]))).inject({ method: 'POST', url: '/api/practice', payload: { subject: 'math', skill: 'x' } })).statusCode).toBe(422);
    expect((await (await setup(null)).inject({ method: 'POST', url: '/api/practice', payload: { subject: 'math', skill: 'x' } })).statusCode).toBe(503);
  });
});

describe('POST /api/practice with mistakes', () => {
  it('R86 accepts up to 50 mistakes with worksheet options', { meta: { guards: ['R86.1'] } }, async () => {
    const mistakes = [{ question: '8 + 5 =', student: '12', correct: '13' }];
    const res = await (await setup(fakeProvider([reply]))).inject({ method: 'POST', url: '/api/practice', payload: { subject: 'math', skill: '加法', mistakes } });
    expect(res.statusCode).toBe(200);
    const many = Array.from({ length: 50 }, () => mistakes[0]);
    const custom = await (await setup(fakeProvider([reply]))).inject({ method: 'POST', url: '/api/practice',
      payload: { subject: 'math', skill: '加法', mistakes: many, count: 6, includeHints: true } });
    expect(custom.json().intro).toMatchObject([{ title: '解题方法提示' }]);
    many.push(mistakes[0]);
    expect((await (await setup(fakeProvider([reply]))).inject({ method: 'POST', url: '/api/practice', payload: { subject: 'math', skill: '加法', mistakes: many } })).statusCode).toBe(400);
  });
});
