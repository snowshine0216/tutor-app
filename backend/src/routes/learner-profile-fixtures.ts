import { GRADE_1, type GradePack } from '@tutor/shared';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeProvider } from '../brain/fake';
import { settingsBrainFor } from '../settings/brain';
import { fakeVoice } from '../voice/fake-provider';
import type { AppDeps } from '../deps';
import type { BrainChoice } from '../brain/defaults';

export const TEST_PACK: GradePack = {
  ...GRADE_1,
  id: 'g-test',
  label: { zh: '测试年级', en: 'Test Grade' },
  usualAge: 9,
  skills: { math: ['测试数学技能'], chinese: ['测试语文技能'], english: ['Test English Skill'] },
  explainMethods: 'TEST_EXPLAIN_METHODS_MARKER',
};

export const gradeReply = JSON.stringify({
  subject: 'math', title: 't', items: [
    { n: 1, question: '8 + 5 =', student_answer: '12', correct_answer: '13', is_correct: false, check: { kind: 'arith', expr: '8+5' } },
  ],
});
const explainReply = JSON.stringify({ items: [{ i: 0, explain_zh: '先算十。', hint_zh: '怎么凑十？' }] });
const pickReply = JSON.stringify({ items: [{ i: 0, notes: [] }] });
const regradeReply = JSON.stringify({ items: [{ i: 0, n: 1, is_correct: true, correct_answer: '13', error_type: 'none' }] });
const practiceReply = JSON.stringify({
  tip: { zh: '方法', examples: ['1+1=2'], mistake: '错' },
  items: [
    { level: 1, q_zh: '1 + 1 = ?', q_en: '1 + 1 = ?', answer: '2', check: { kind: 'arith', expr: '1+1' }, choices: [], hint_zh: '再加一个？', hint_en: 'One more?' },
    { level: 2, q_zh: '2 加几等于 5？', q_en: '2 + ? = 5', answer: '3', check: { kind: 'arith', expr: '5-2' }, choices: [], hint_zh: '从 2 往上数？', hint_en: 'Count up?' },
    { level: 3, q_zh: '小红有 3 颗糖，又得 1 颗，共几颗？', q_en: '3 and 1?', answer: '4', check: { kind: 'arith', expr: '3+1' }, choices: [], hint_zh: '用加法还是减法？', hint_en: 'Add or subtract?' },
  ],
});
const readReply = JSON.stringify({
  subject: 'math', visibleLabels: ['1'], points: [],
  questions: [{ label: '1', kind: 'fill', sentence: '3 + 4 = ?', options: [], meaning: '问 3 加 4', prompt: '先想一想？', answer: '7', check: { kind: 'arith', expr: '3+4' } }],
});
const askReply = JSON.stringify({ reply: '先看题目在问什么？' });

export const FLOW_REPLIES = [gradeReply, pickReply, explainReply, practiceReply, regradeReply, readReply, askReply];
export const NOTE_REPLIES = [gradeReply, regradeReply, readReply, askReply, pickReply, explainReply, practiceReply];

export const setupProfileServer = async (replies: string[], extra: Partial<AppDeps> = {}) => {
  const db = openDb(':memory:');
  const provider = fakeProvider(replies, 'fake-test-model');
  const voice = fakeVoice();
  const videoPrompts: string[] = [];
  const videoFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { input?: { prompt?: string } };
    if (body.input?.prompt) videoPrompts.push(body.input.prompt);
    return new Response(JSON.stringify({ output: { task_id: 'task-1', task_status: 'PENDING' } }), { status: 200 });
  }) as typeof fetch;
  const pickBrain = (c: BrainChoice) => ({ provider, effort: c.effort });
  const deps: AppDeps = {
    config: testConfig({ DEEPSEEK_API_KEY: 'k', DASHSCOPE_API_KEY: 'k', HAPPY_WAN_WORKSPACE_ID: 'ws-test', TUTOR_FOLLOWUP_ENABLED: '1' }),
    db, pickBrain, brainFor: settingsBrainFor(db, pickBrain), voice: () => voice.provider, videoFetch, ...extra,
  };
  return { app: await buildServer(deps), provider, voice, videoPrompts };
};

export type ProfileHarness = Awaited<ReturnType<typeof setupProfileServer>>;
export const lastPrompt = (calls: { prompt: string }[]) => calls[calls.length - 1].prompt;
export const prevPrompt = (calls: { prompt: string }[]) => calls[calls.length - 2].prompt;
export const openVoice = async (h: ProfileHarness) => {
  const ws = await h.app.injectWS('/ws/voice', { headers: { host: 'localhost:8787' } });
  await new Promise((r) => setTimeout(r, 40));
  return ws;
};
export const seedNote = (h: ProfileHarness) => h.app.inject({
  method: 'POST', url: '/api/knowledge',
  payload: { subject: 'math', topic: '积木', state: 'learned', note: '用积木拼一拼', pitfalls: '' },
});
