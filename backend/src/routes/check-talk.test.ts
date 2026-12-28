import { rmSync } from 'node:fs';
import { expect, it, onTestFinished, vi } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { recentUsage } from '../usage/ledger';

const question = '13 - 8 = □';
const grade = JSON.stringify({ subject: 'math', title: '减法', items: [
  { question, student_answer: '6', correct_answer: '5', accepted_answers: ['五'], is_correct: false,
    check: { kind: 'arith', expr: '13-8' }, explain_zh: '答案是 5。' },
] });

const count = (expr: string, expected: number) => ({ kind: 'calc', expr, expected });
const accepted = (...answers: string[]) => ({ kind: 'accepted', accepted: answers });
const plan = JSON.stringify({ noteFits: false, noteId: null, steps: [
  { goal: '看个位', question: '13 的个位是 3，3 够减 8 吗？', check: accepted('不够'),
    hint: '3 比 8 小吗？', hintCheck: accepted('小'), together: '不够减。' },
  { goal: '算出来', question: '13 减 8 等于几？', check: count('13-8', 5),
    hint: '10 减去 8 剩下的 2，再加上 3，一共有几个？', hintCheck: count('2+3', 5), together: '13 − 8 = 5。' },
], closingQuestion: '你是先从哪个数里减的？' });

const world = async (replies = [plan], sheet = grade) => {
  const config = testConfig({ TUTOR_FOLLOWUP_ENABLED: undefined });
  const db = openDb(':memory:');
  const provider = fakeProvider([sheet, ...replies]);
  const brainFor = () => ({ provider, effort: 'off' as const });
  const app = await buildServer({ config, db, brainFor, pickBrain: brainFor });
  onTestFinished(async () => { await app.close(); db.close(); rmSync(config.dataDir, { recursive: true, force: true }); });
  const post = async (url: string, payload: object) => {
    const reply = await app.inject({ method: 'POST', url, payload });
    expect(reply.statusCode).toBe(200);
    return reply.json();
  };
  const open = () => post('/api/grade', { image: 'test-photo', forCheck: true });
  const mark = (checkId: string) => post('/api/check/confirm', { checkId, edits: {} });
  const start = (checkId: string) => post('/api/check/talk/start', { checkId, item: 0 });
  const send = (checkId: string, session: string, event: object) => post('/api/check/talk/event', { checkId, item: 0, session, event });
  return { app, db, provider, post, open, mark, start, send };
};

const assertHidden = (item: object) => {
  expect(Object.keys(item).filter(key => ['correct_answer', 'accepted_answers', 'explain_zh'].includes(key))).toEqual([]);
};

const assertHiddenRecap = (recap: { lines: unknown }) => {
  expect(recap.lines).toEqual([{ language: 'zh', text: '对，答案是 “5”，是你自己算出来的！你是先从哪个数里减的？' }]);
  expect(recap).not.toHaveProperty('answer');
  expect(JSON.stringify(recap)).not.toContain('应该是');
};

it('keeps the key out of the child JSON through the recap and saves the full key for parents', { meta: { guards: ['R371.1'] } }, async () => {
  const w = await world();
  const reading = await w.open();
  assertHidden(reading.items[0]);
  expect(w.provider.calls).toHaveLength(1);
  const marked = await w.mark(reading.checkId);
  assertHidden(marked.items[0]);
  expect(marked.attempts[0]).toMatchObject({ correct: '', student: '6', right: false });
  await w.post('/api/attempts', { checkId: reading.checkId, attempts: marked.attempts });
  expect((await w.app.inject('/api/attempts')).json().rows).toContainEqual(expect.objectContaining({ correct: '5', student: '6' }));
  await expect.poll(async () => (await w.start(reading.checkId)).kind).toBe('turn');
  const { session } = await w.start(reading.checkId);
  const child = (text: string) => w.send(reading.checkId, session, { type: 'child', text });
  expect(await child('不够')).toMatchObject({ step: 1 });
  assertHiddenRecap(await child('5'));
  expect(await child('从 10 里减')).toMatchObject({ ended: true, answer: '5' });
  expect(await child('再说一遍')).toMatchObject({ kind: 'expired', message: expect.any(String) });
});

it('shares planning across duplicate starts and buys the written explanation only on fallback', { meta: { guards: ['R371.2'] } }, async () => {
  const w = await world(['{}', '{}', '{"items":[{"i":0,"explain_zh":"先从十里减，答案是 5。"}]}'], grade.replace('explain_zh', 'ignored'));
  const { checkId } = await w.open();
  await w.mark(checkId);
  await expect.poll(async () => (await w.start(checkId)).kind).toBe('written');
  const results = await Promise.all([w.start(checkId), w.start(checkId)]);
  expect(results[0]).toEqual(results[1]);
  expect(results[0]).toMatchObject({ answer: '5', explanation: { explain_zh: '先从十里减，答案是 5。' } });
  expect(recentUsage(w.db, 20).map(r => r.purpose).sort()).toEqual(['explain', 'grade', 'teach-plan', 'teach-plan']);
});

it('expires an idle session and allows the same checked item to start again', { meta: { guards: ['R371.3'] } }, async () => {
  const w = await world();
  const { checkId } = await w.open();
  await w.mark(checkId);
  await expect.poll(async () => (await w.start(checkId)).kind).toBe('turn');
  const first = await w.start(checkId);
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 30 * 60_000);
  try {
    expect(await w.send(checkId, first.session, { type: 'repeat' })).toMatchObject({ kind: 'expired', message: expect.any(String) });
    expect((await w.start(checkId)).session).not.toBe(first.session);
  } finally { clock.mockRestore(); }
});

it('a tap reveals during a pending speaker turn and suppresses the stale reply', { meta: { guards: ['R371.5'] } }, async () => {
  const w = await world();
  const original = w.provider.complete;
  const speaking = vi.fn();
  w.provider.complete = req => {
    if (!req.prompt.includes('用一句话直接回答她的问题')) return original(req);
    speaking();
    return new Promise(() => {});
  };
  const { checkId } = await w.open();
  await w.mark(checkId);
  await expect.poll(async () => (await w.start(checkId)).kind).toBe('turn');
  const { session } = await w.start(checkId);
  const pending = w.send(checkId, session, { type: 'child', text: '为什么不用 3 减？' });
  await vi.waitFor(() => expect(speaking).toHaveBeenCalled());
  const tap = await w.send(checkId, session, { type: 'reveal_answer', via: 'tap' });
  expect(tap).toMatchObject({ kind: 'turn', answer: '5', ended: true });
  expect(await pending).toMatchObject({ kind: 'expired' });
});

it('typed answer requests get one hint and then reveal the answer', { meta: { guards: ['R371.6'] } }, async () => {
  const w = await world();
  const { checkId } = await w.open();
  await w.mark(checkId);
  await expect.poll(async () => (await w.start(checkId)).kind).toBe('turn');
  const { session } = await w.start(checkId);
  const request = { type: 'child', text: '告诉我答案' };
  const first = await w.send(checkId, session, request);
  expect(first.ended).toBe(false);
  expect(first.answer).toBeUndefined();
  expect(await w.send(checkId, session, request)).toMatchObject({ kind: 'turn', answer: '5', ended: true });
});


const trafficPlan = JSON.stringify({ noteFits: false, noteId: null, steps: [
  { goal: 'Notice the light', clue: 'Look at the light.', question: 'What color is the light?', check: accepted('red', '红色'),
    hint: 'Is the light red or green?', hintCheck: accepted('red', '红色'), together: 'The light is red.', questionZh: '灯是什么颜色？', hintZh: '灯是红色还是绿色？',
    clueZh: '看看这盏灯。', togetherZh: '灯是红色的。' },
  { goal: 'Choose the word', clue: 'Think about the light.', question: 'Do we go or stop?', check: { ...accepted('stop'), wrong: ['go'] },
    hint: 'Which word fits: go or stop?', hintCheck: { ...accepted('stop'), wrong: ['go'] }, together: 'We stop.', questionZh: '选 go 还是 stop？', hintZh: '红灯时，选 go 还是 stop？',
    clueZh: '想想灯的颜色。', togetherZh: '我们选 stop。' },
], closingQuestion: 'Which color helped you choose?' });
const trafficSheet = JSON.stringify({ subject: 'english', title: 'Traffic', items: [
  { question: 'At a red light, we ___. (go / stop)', options: ['go', 'stop'], student_answer: 'go', correct_answer: 'stop',
    is_correct: false, explain_zh: '红灯要停。' },
] });

it('the check route keeps a talk open when stop is a printed answer', { meta: { guards: ['R371.7'] } }, async () => {
  const w = await world([trafficPlan], trafficSheet);
  const { checkId } = await w.open();
  await w.mark(checkId);
  await expect.poll(async () => (await w.start(checkId)).kind).toBe('turn');
  const { session } = await w.start(checkId);
  const child = (text: string) => w.send(checkId, session, { type: 'child', text });
  expect(await child('red')).toMatchObject({ step: 1, ended: false });
  expect(await child('stop')).toMatchObject({ question: 'Which color helped you choose?', ended: false });
  expect(await child('red')).toMatchObject({ answer: 'stop', ended: true });
});
