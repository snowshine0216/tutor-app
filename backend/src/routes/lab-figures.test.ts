import { describe, expect, it } from 'vitest';
import { GRADE_1, resolveProfile, type GradePack } from '@tutor/shared';
import { FIGURE_SPEC, gradePrompt } from '../brain/prompts';
import { fakeProvider } from '../brain/fake';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';

const reply = JSON.stringify({
  subject: 'math', title: '比大小', items: [
    { n: 1, question: '9 ○ 6+4', student_answer: '<', correct_answer: '<', is_correct: true, check: { kind: 'compare', left: '9', right: '6+4' } },
  ],
});
const TEST_PACK: GradePack = {
  ...GRADE_1, id: 'g-test', label: { zh: '测试年级', en: 'Test Grade' }, usualAge: 9,
  skills: { math: ['测试数学技能'], chinese: ['测试语文技能'], english: ['Test English Skill'] },
};
const truth = [{ n: 1, question: '9 ○ 6+4', answer: '<' }];
const runs = [{ provider: 'deepseek', effort: 'off' }];

const labApp = async (figures: '0' | '1', db = openDb(':memory:')) => {
  const deepseek = fakeProvider([reply, reply, reply]);
  const qwen = fakeProvider([reply, reply, reply], 'qwen3.8-flash');
  const app = await buildServer({
    config: testConfig({ FIGURES_ENABLED: figures, DEEPSEEK_API_KEY: 'k' }), db, gradePacks: [GRADE_1, TEST_PACK],
    brainFor: () => ({ provider: qwen, effort: 'low' }),
    pickBrain: (c) => ({ provider: c.provider === 'qwen' ? qwen : deepseek, effort: c.effort }),
  });
  return { app, db, deepseek };
};

const runFixture = async (app: Awaited<ReturnType<typeof buildServer>>, id: string) =>
  app.inject({ method: 'POST', url: '/api/lab/run', payload: { fixtureId: id, runs } });

const statsRuns = async (app: Awaited<ReturnType<typeof buildServer>>) =>
  ((await app.inject({ method: 'GET', url: '/api/lab/stats' })).json().stats as { runs: number }[])[0]?.runs ?? 0;

const checkFiguresLab = async () => {
  const off = await labApp('0');
  const on = await labApp('1', off.db);
  try {
    await on.app.inject({ method: 'PUT', url: '/api/settings', payload: { grade: 'g-test', age: 9, textbook: '北师大版' } });
    const { id } = (await on.app.inject({ method: 'POST', url: '/api/lab/fixtures', payload: { image: 'AAA', mime: 'image/jpeg', subject: 'math', truth } })).json();
    expect((await runFixture(on.app, id)).statusCode).toBe(200);
    const prompt = on.deepseek.calls[0].prompt;
    const profile = resolveProfile({ grade: 'g-test', age: 9, textbook: '北师大版' }, [GRADE_1, TEST_PACK]);
    expect(prompt).toBe(gradePrompt('math', false, profile));
    expect([prompt.includes(FIGURE_SPEC), prompt.includes('Test Grade'), await statsRuns(on.app)]).toEqual([false, true, 1]);
    expect((await runFixture(off.app, id)).statusCode).toBe(200);
    expect(await statsRuns(on.app)).toBe(2);
  } finally {
    await on.app.close();
    await off.app.close();
  }
};

describe('Lab prompt and counting with FIGURES_ENABLED', () => {
  it('SAME: Lab keeps the merge-base grading prompt when figures are on and still counts those runs', { meta: { guards: ['R364.35'] } }, checkFiguresLab);
});
