import { describe, it, expect } from 'vitest';
import { GRADE_1, type GradePack } from '@tutor/shared';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeProvider } from '../brain/fake';
import { recentUsage } from '../usage/ledger';
import { listLabRuns } from '../lab/store';
import type { AppDeps } from '../deps';

const reply = (answer: string) => JSON.stringify({ subject: 'math', title: '比大小', items: [
  { n: 1, question: '9 ○ 6+4', student_answer: answer, correct_answer: '<', is_correct: true, check: { kind: 'compare', left: '9', right: '6+4' } },
] });

const setup = () => {
  const db = openDb(':memory:');
  const providers = { deepseek: fakeProvider([reply('>')]), qwen: fakeProvider([reply('<')], 'qwen3.8-flash') };
  const deps: AppDeps = {
    config: testConfig({ DEEPSEEK_API_KEY: 'k' }), db,
    brainFor: () => ({ missing: 'X' }),
    pickBrain: (c) => ({ provider: providers[c.provider], effort: c.effort }),
  };
  return { db, app: buildServer(deps) };
};
const runs = [{ provider: 'deepseek', effort: 'off' }, { provider: 'qwen', effort: 'low' }];

describe('POST /api/lab/run', () => {
  it('returns one column per model with disagreements flagged, logs lab usage and saves the runs', async () => {
    const { db, app } = setup();
    const res = await (await app).inject({ method: 'POST', url: '/api/lab/run', payload: { image: 'AAA', mime: 'image/jpeg', runs } });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.columns.map((c: { model: string }) => c.model)).toEqual(['deepseek-flash', 'qwen3.8-flash']);
    expect(body.columns[0].items[0]).toMatchObject({ student_answer: '>', is_correct: false, verified: true });
    expect(body.disagree).toEqual([1]);
    expect(recentUsage(db, 10).map((r) => r.purpose)).toEqual(['lab', 'lab']);
    expect(listLabRuns(db, { runId: body.runId })).toHaveLength(2);
  });
  it('400 with no runs or an unknown model', async () => {
    const { app } = setup();
    const a = await (await app).inject({ method: 'POST', url: '/api/lab/run', payload: { image: 'AAA', runs: [] } });
    const b = await (await app).inject({ method: 'POST', url: '/api/lab/run', payload: { image: 'AAA', runs: [{ provider: 'claude', effort: 'off' }] } });
    expect([a.statusCode, b.statusCode]).toEqual([400, 400]);
  });
});

describe('GET /api/brain/models', () => {
  it('lists both models with availability, the missing env var and the effort levels', async () => {
    const { app } = setup();
    const res = await (await app).inject({ method: 'GET', url: '/api/brain/models' });
    expect(res.json()).toEqual({
      efforts: ['off', 'low', 'medium', 'high'],
      models: [
        { id: 'deepseek', model: 'deepseek-flash', label: 'DeepSeek Flash', available: true },
        { id: 'qwen', model: 'qwen3.8-flash', label: 'Qwen 3.8 Flash', available: false, missing: 'DASHSCOPE_API_KEY' },
      ],
    });
  });
});

const profileLabSetup = async () => {
  const testPack: GradePack = {
    ...GRADE_1, id: 'g-test', label: { zh: '测试年级', en: 'Test Grade' }, usualAge: 9,
    skills: { math: ['测试数学技能'], chinese: ['测试语文技能'], english: ['Test English Skill'] },
    explainMethods: 'TEST_EXPLAIN_METHODS_MARKER',
  };
  const db = openDb(':memory:');
  const deepseek = fakeProvider([reply('<'), reply('<')]);
  const qwen = fakeProvider([reply('<'), reply('<')], 'qwen3.8-flash');
  const providers = { deepseek, qwen };
  const app = await buildServer({
    config: testConfig(), db, gradePacks: [GRADE_1, testPack],
    brainFor: () => ({ provider: qwen, effort: 'low' }),
    pickBrain: (c) => ({ provider: providers[c.provider], effort: c.effort }),
  });
  return { app, deepseek, qwen };
};

const checkProfileLabPrompts = async (app: Awaited<ReturnType<typeof buildServer>>, qwen: ReturnType<typeof fakeProvider>, deepseek: ReturnType<typeof fakeProvider>, truth: { n: number; question: string; answer: string }[]) => {
  await app.inject({ method: 'PUT', url: '/api/settings', payload: { grade: 'g-test', age: 9, textbook: '北师大版', learnerNote: '秘密备注' } });
  const { id } = (await app.inject({ method: 'POST', url: '/api/lab/fixtures', payload: { image: 'AAA', mime: 'image/jpeg', subject: 'math', truth } })).json();
  await app.inject({ method: 'POST', url: '/api/grade', payload: { image: 'AAA', mime: 'image/jpeg', subject: 'math' } });
  const run = await app.inject({ method: 'POST', url: '/api/lab/run', payload: { fixtureId: id, runs: [{ provider: 'deepseek', effort: 'off' }] } });
  expect(run.statusCode).toBe(200);
  expect(deepseek.calls[0].prompt).toBe(qwen.calls[0].prompt);
  ['Test Grade', '北师大版', '9-year-old'].forEach((s) => expect(deepseek.calls[0].prompt).toContain(s));
  expect(deepseek.calls[0].prompt).not.toContain('秘密备注');
};

describe('Lab fixtures and accuracy (T11)', () => {
  const tmpSetup = async () => {
    const db = openDb(':memory:');
    const providers = { deepseek: fakeProvider([reply('>')]), qwen: fakeProvider([reply('<')], 'qwen3.8-flash') };
    const deps: AppDeps = {
      config: testConfig(), db,
      brainFor: () => ({ missing: 'X' }),
      pickBrain: (c) => ({ provider: providers[c.provider], effort: c.effort }),
    };
    return { db, app: await buildServer(deps) };
  };
  const truth = [{ n: 1, question: '9 ○ 6+4', answer: '<' }];

  it('saves a fixture, runs it by id, scores each column and stores accuracy; stats aggregate the runs', async () => {
    const { db, app } = await tmpSetup();
    const saved = await app.inject({ method: 'POST', url: '/api/lab/fixtures', payload: { image: 'AAA', mime: 'image/jpeg', subject: 'math', truth } });
    expect(saved.statusCode).toBe(200);
    const { id } = saved.json();
    expect((await app.inject({ method: 'GET', url: '/api/lab/fixtures' })).json().fixtures).toHaveLength(1);

    const run = await app.inject({ method: 'POST', url: '/api/lab/run', payload: { fixtureId: id, runs } });
    expect(run.statusCode).toBe(200);
    expect(run.json().columns.map((c: { score: { accuracy: number } }) => c.score.accuracy)).toEqual([0, 1]);
    expect(listLabRuns(db, { runId: run.json().runId }).map((r) => [r.fixtureId, r.accuracy])).toEqual([[id, 0], [id, 1]]);

    const stats = (await app.inject({ method: 'GET', url: '/api/lab/stats' })).json().stats;
    expect(stats.map((s: { model: string; accuracy: number }) => [s.model, s.accuracy])).toEqual([['deepseek-flash', 0], ['qwen3.8-flash', 1]]);
  });
  it('T51b: a saved label keeps the name of each step of a word problem', async () => {
    const { app } = await tmpSetup();
    const steps = [{ n: 1, part: '算式', question: 'q', answer: '15-6=9' }, { n: 1, part: '答', question: 'q', answer: '9' }];
    expect((await app.inject({ method: 'POST', url: '/api/lab/fixtures', payload: { image: 'AAA', truth: steps } })).statusCode).toBe(200);
    const [f] = (await app.inject({ method: 'GET', url: '/api/lab/fixtures' })).json().fixtures;
    expect(f.truth.map((t: { part?: string }) => t.part)).toEqual(['算式', '答']);
  });
  it('404 for an unknown fixture; 400 with neither image nor fixtureId; delete works', async () => {
    const { app } = await tmpSetup();
    expect((await app.inject({ method: 'POST', url: '/api/lab/run', payload: { fixtureId: 'nope', runs } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/api/lab/run', payload: { runs } })).statusCode).toBe(400);
    const { id } = (await app.inject({ method: 'POST', url: '/api/lab/fixtures', payload: { image: 'AAA', truth } })).json();
    expect((await app.inject({ method: 'DELETE', url: `/api/lab/fixtures/${id}` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/lab/fixtures' })).json().fixtures).toEqual([]);
  });

  it('uses the active learner profile prompt and isolates fixture stats by profile', { meta: { guards: ['R364.8'] } }, async () => {
    const { app, qwen, deepseek } = await profileLabSetup();
    try {
      await checkProfileLabPrompts(app, qwen, deepseek, truth);
      expect((await app.inject({ method: 'GET', url: '/api/lab/stats' })).json().stats).toHaveLength(1);
      await app.inject({ method: 'PUT', url: '/api/settings', payload: { grade: 'g1', age: 7, textbook: '人教版' } });
      expect((await app.inject({ method: 'GET', url: '/api/lab/stats' })).json().stats).toHaveLength(0);
    } finally { await app.close(); }
  });
});
