import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { bootFakeServer, FIXTURES, PLACEHOLDER_KEYS } from './server';

const image = (name: string) => readFileSync(`${FIXTURES}/images/${name}`).toString('base64');
const now = new Date('2026-12-11T10:00:00+08:00');
const host = { host: '127.0.0.1:8788' };

describe('bootFakeServer: the real app on scripted providers (QD2)', () => {
  it('boots with an empty env (no keys, no network) in a temp dataDir, and /api/grade marks the scripted reply with the real calculator', async () => {
    const s = await bootFakeServer({ env: {}, now });
    try {
      expect(s.dataDir.startsWith(tmpdir())).toBe(true);
      const res = await s.app.inject({ method: 'POST', url: '/api/grade', headers: host, payload: { image: image('sheet-2.png'), mime: 'image/png' } });
      expect(res.statusCode).toBe(200);
      const items = res.json().items as { n: number; is_correct: boolean; correct_answer: string; calcFixed?: boolean }[];
      // The scripted model says 12 - 5 = 8 is right and 10 > 3 + 8 is right; the calculator overrules both.
      expect(items.find((i) => i.n === 1)).toMatchObject({ is_correct: false, calcFixed: true });
      expect(items.find((i) => i.n === 5)).toMatchObject({ is_correct: false, calcFixed: true });
      expect(items.find((i) => i.n === 4)).toMatchObject({ is_correct: true });
    } finally { await s.close(); }
  });

  it('the cut-off question is passed on as skipped, not guessed', async () => {
    const s = await bootFakeServer({ env: {}, now });
    try {
      const res = await s.app.inject({ method: 'POST', url: '/api/grade', headers: host, payload: { image: image('sheet-3.png'), mime: 'image/png' } });
      expect(res.json()).toMatchObject({ skipped: ['第4题右边没拍全'] });
      expect(res.json().items).toHaveLength(3);
    } finally { await s.close(); }
  });

  it('/api/explain answers from the scripted explain reply (so 听讲解 works offline)', async () => {
    const s = await bootFakeServer({ env: {}, now });
    try {
      const payload = { worksheetId: 'w1', subject: 'math', items: [{ question: '7 + 6 =', student: '12', correct: '13' }] };
      const res = await s.app.inject({ method: 'POST', url: '/api/explain', headers: host, payload });
      expect(res.statusCode).toBe(200);
      expect(res.json().items[0].explain_zh).toMatch(/凑成 10/);
    } finally { await s.close(); }
  });

  it('/api/practice answers six questions, levels 1-6, every key agreeing with the calculator (J3)', async () => {
    const s = await bootFakeServer({ env: {}, now });
    try {
      const res = await s.app.inject({ method: 'POST', url: '/api/practice', headers: host, payload: { subject: 'math', skill: '20以内的进位加法' } });
      expect(res.statusCode).toBe(200);
      const items = res.json().items as { level: number; answer: string }[];
      expect(items.map((i) => i.level)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(items.map((i) => i.answer)).toEqual(['10', '10', '13', '13', '16', '14']);
    } finally { await s.close(); }
  });

  it('a 语文 sheet is graded as chinese and its explanations come from the 语文 reply (J6)', async () => {
    const s = await bootFakeServer({ env: {}, now });
    try {
      const grade = await s.app.inject({ method: 'POST', url: '/api/grade', headers: host, payload: { image: image('sheet-4.png'), mime: 'image/png' } });
      expect(grade.json()).toMatchObject({ subject: 'chinese' });
      expect((grade.json().items as { is_correct: boolean }[]).map((i) => i.is_correct)).toEqual([true, true, false, false]);
      const payload = { worksheetId: 'w4', subject: 'chinese', items: [{ question: '给“大”注音', student: 'dā', correct: 'dà' }] };
      const ex = await s.app.inject({ method: 'POST', url: '/api/explain', headers: host, payload });
      expect(ex.json().items[0].explain_zh).toMatch(/第四声/);
    } finally { await s.close(); }
  });

  it('placeholder keys make the parent pages list both models as available, while every call still goes to a scripted brain (J7, J8)', async () => {
    const s = await bootFakeServer({ env: PLACEHOLDER_KEYS, now });
    try {
      const models = (await s.app.inject({ method: 'GET', url: '/api/settings', headers: host })).json().models as { id: string; available: boolean }[];
      expect(models.map((m) => [m.id, m.available])).toEqual([['deepseek', true], ['qwen', true]]);
      expect(Object.values(PLACEHOLDER_KEYS).every((v) => v.startsWith('fake-'))).toBe(true);
      await s.app.inject({ method: 'PUT', url: '/api/settings', headers: host, payload: { grading: { provider: 'deepseek', effort: 'low' } } });
      expect(s.brain('grading').model).toBe('fake-deepseek');
    } finally { await s.close(); }
  });

  it('serves the seeded history and follows the grading model chosen in settings', async () => {
    const s = await bootFakeServer({ env: {}, now });
    try {
      const health = await s.app.inject({ method: 'GET', url: '/api/health', headers: host });
      expect(health.statusCode).toBe(200);
      expect(s.brain('grading').model).toMatch(/^fake-/);
      expect(s.brain('grading').id).toBe(s.settings().grading.provider);
    } finally { await s.close(); }
  });
});
