import Fastify from 'fastify';
import { expect, it } from 'vitest';
import { assessTurn, parseLesson } from '../brain/reading';
import { fakeProvider } from '../brain/fake';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { OFF } from '../figures/feature';
import { defer } from '../voice/tools/get-method-fixtures';
import { readingKit } from '../voice/tools/reading';
import { readingRoutes } from './reading';
import { ENGLISH, beVerb } from './reading-notes-fixtures';
import { done, listen, setup } from './learning-support';

const help = 'when do I use is';
const sheet = { ...ENGLISH, questions: [
  { ...ENGLISH.questions[0], sentence: 'I ___ happy.', answer: 'a. am' },
  { ...ENGLISH.questions[1], kind: 'choose', answer: 'a. Fine, thanks!', options: ['a. Fine, thanks!', 'b. How do you do?'] },
] };
const pick = '{"items":[{"i":0,"notes":[1]}]}';
const reply = '{"reply":"Can you tell me more?"}';

const open = async (...answers: string[]) => {
  const h = await setup([JSON.stringify(sheet), ...answers]);
  await h.post('/api/knowledge', beVerb);
  const { id } = (await h.post('/api/read', { image: 'photo' })).json();
  return { ...h, id, ask: (question: string, n = 1) => h.post('/api/read/ask', { id, n, question }) };
};

it('ASK: a typed method question gets notes without saving a wrong answer', { meta: { guards: ['R341.1'] } }, async () => {
  const h = await open(pick, reply);
  try {
    const res = await h.ask(help);
    expect(res.statusCode).toBe(200);
    expect(h.db.prepare('SELECT student FROM attempts').all()).toEqual([]);
    expect(res.json()).not.toHaveProperty('mistake');
    expect(h.provider.calls[2].prompt).toContain(beVerb.note);
    expect(h.provider.calls[2].prompt).not.toContain('代码已经核对过');
  } finally { await done(h.app, h.db); }
});

it('ASK: method wording only suppresses wrong verdicts for non-option phrases', { meta: { guards: ['R341.11'] } }, () => {
  const context = { lesson: { id: 'test', ...parseLesson(JSON.stringify(sheet)) }, turns: [] };
  const cases = [
    [1, help, 'none'], [1, 'why is it is?', 'none'], [1, 'when do I use am', 'right'],
    [1, 'is', 'wrong'], [1, 'b', 'wrong'], [1, 'b. is', 'wrong'], [1, 'I is happy', 'wrong'],
    [2, 'How do you do?', 'wrong'], [2, 'b. How do you do?', 'wrong'], [1, 'why', 'none'], [1, 'how', 'none'],
  ] as const;
  expect(cases.map(([n, text]) => {
    const result = assessTurn(context, text, n);
    return result.kind === 'verdict' ? (result.verdict.right ? 'right' : 'wrong') : result.kind;
  })).toEqual(cases.map(([, , expected]) => expected));
});

it('VOICE: a spoken method question on a reading photo saves nothing', { meta: { guards: ['R341.12'] } }, async () => {
  const h = await open();
  const { socket } = await listen(h.app, '/ws/voice?reading=' + h.id + '&q=1');
  try {
    await expect.poll(() => h.voice.opened.length).toBe(1);
    h.voice.emit().userText?.(help, true);
    expect(h.db.prepare('SELECT student, is_right FROM attempts').all()).toEqual([]);
  } finally { socket.terminate(); await done(h.app, h.db); }
});

const kitLesson = { id: 'kit', ...parseLesson(JSON.stringify(sheet)) };
const ASKED = '她在提问，不是在作答。不要判对错，也不要泄露答案，先回答她的问题再请她试着作答。';
const spoken = (text: string) => {
  const saved: { student: string; right: boolean }[] = [];
  const kit = readingKit(kitLesson, { judgeAnswers: true, onAnswer: (_q, student, verdict) => { saved.push({ student, right: verdict.right }); } });
  return { kind: kit.resolveTurn(text, 1).kind, saved };
};
const checked = async (answer: string) => {
  const saved: { student: string; right: boolean }[] = [];
  const kit = readingKit(kitLesson, { judgeAnswers: true, onAnswer: (_q, student, verdict) => { saved.push({ student, right: verdict.right }); } });
  const output = (await kit.run([{ callId: 'c', name: 'check_answer', args: { n: 1, answer } }]))[0].output as { next?: string };
  return { saved, asked: output.next === ASKED };
};

it('VOICE: spoken wrong answers stay wrong and method questions save nothing', { meta: { guards: ['R341.17'] } }, async () => {
  const wrong = ['is', 'b', 'b. is', 'I is happy'];
  const asks = [help, '什么时候用 is'];
  expect(wrong.map((text) => spoken(text).saved)).toEqual(wrong.map(() => [{ student: 'b. is', right: false }]));
  expect(asks.map(spoken)).toEqual(asks.map(() => ({ kind: 'continue', saved: [] })));
  expect(spoken('when do I use am').saved).toEqual([{ student: 'a. am', right: true }]);
  expect(spoken(`${help} 下一题`).saved).toEqual([]);
  expect(await Promise.all(asks.map(checked))).toEqual(asks.map(() => ({ saved: [], asked: true })));
  expect((await checked('b. is')).saved).toEqual([{ student: 'b. is', right: false }]);
});

it('ASK: notes for a typed follow-up use the active question number n', { meta: { guards: ['R341.6'] } }, async () => {
  const h = await open(pick, reply);
  try {
    expect((await h.ask('怎么做？', 2)).statusCode).toBe(200);
    const prompt = h.provider.calls[2].prompt;
    const notes = prompt.split('\n').find((line) => line.startsWith('{"records"'))!;
    expect(JSON.parse(notes).items).toEqual([{ n: 2, records: ['K1'], possible: true }]);
    expect(prompt).toContain('items 按题号 n');
  } finally { await done(h.app, h.db); }
});

const openOverlap = async () => {
  const db = openDb(':memory:');
  const provider = fakeProvider([]);
  const entered = defer<void>();
  const resume = defer<void>();
  provider.complete = async (req) => {
    if (req.prompt.includes('"question":"first request?"')) { entered.resolve(); await resume.promise; }
    const text = req.images?.length ? JSON.stringify(sheet) : reply;
    return { text, usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 }, latencyMs: 1 };
  };
  const app = Fastify();
  const lookup = readingRoutes(app, { db, config: testConfig({ TUTOR_FOLLOWUP_ENABLED: '1' }), figures: OFF,
    pickBrain: () => ({ missing: 'test' }), brainFor: () => ({ provider, effort: 'off' }) });
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  const { id } = (await post('/api/read', { image: 'photo' })).json();
  const ask = (question: string) => post('/api/read/ask', { id, n: 2, question });
  return { db, app, lookup, id, ask, entered, resume };
};

const mathSheet = { subject: 'math', questions: [
  { sentence: '8 + 5 = ___', meaning: '算一算', prompt: '等于几？', options: [], answer: '13', check: { kind: 'arith', expr: '8+5' }, kind: 'other' },
  { sentence: '9 + 4 = ___', meaning: '算一算', prompt: '等于几？', options: [], answer: '13', check: { kind: 'arith', expr: '9+4' }, kind: 'other' },
] };
const mathLesson = { id: 'math', ...parseLesson(JSON.stringify(mathSheet)) };
const kindOf = (result: ReturnType<typeof assessTurn>) => result.kind === 'verdict' ? (result.verdict.right ? 'right' : 'wrong') : result.kind;

it('ASK: a typed method question that looks unclear is not an answer', { meta: { guards: ['R341.18'] } }, () => {
  const context = { lesson: kitLesson, turns: [] };
  const math = { lesson: mathLesson, turns: [] };
  const asks = ['I do not know', "I'm not sure", "I can't do it", '选a还是b', '是a还是b', 'am 和 is 有什么区别'] as const;
  const unsure = ['not a', 'a and b', 'I think is or am'] as const;
  expect(asks.map((text) => kindOf(assessTurn(context, text, 1)))).toEqual(asks.map(() => 'none'));
  expect(kindOf(assessTurn(math, '用加法还是减法', 1))).toBe('none');
  expect(unsure.map((text) => kindOf(assessTurn(context, text, 1)))).toEqual(unsure.map(() => 'confirm'));
});

it('ASK: a typed unclear method question gets notes without saving', { meta: { guards: ['R341.19'] } }, async () => {
  const h = await open(pick, reply);
  try {
    const res = await h.ask('I do not know');
    expect(res.statusCode).toBe(200);
    expect(h.db.prepare('SELECT student FROM attempts').all()).toEqual([]);
    expect(res.json()).not.toHaveProperty('mistake');
    expect(h.provider.calls[2].prompt).toContain(beVerb.note);
    expect(h.provider.calls[2].prompt).not.toContain('有犹豫');
  } finally { await done(h.app, h.db); }
});

const spokenYes = (text: string) => {
  const saved: { student: string; right: boolean }[] = [];
  const kit = readingKit(kitLesson, { judgeAnswers: true, onAnswer: (_q, student, verdict) => { saved.push({ student, right: verdict.right }); } });
  const first = kit.resolveTurn(text, 1);
  const yes = kit.resolveTurn('Yes', 1);
  return { first: first.kind, yes: yes.kind, saved };
};

it('VOICE: a spoken unclear method question continues without confirming or saving', { meta: { guards: ['R341.20'] } }, async () => {
  const asks = ['I do not know', "I'm not sure", "I can't do it", '选a还是b', '是a还是b', 'am 和 is 有什么区别'] as const;
  const mathSaved: { student: string; right: boolean }[] = [];
  const mathKit = readingKit(mathLesson, { judgeAnswers: true, onAnswer: (_q, student, verdict) => { mathSaved.push({ student, right: verdict.right }); } });
  expect(asks.map(spoken)).toEqual(asks.map(() => ({ kind: 'continue', saved: [] })));
  expect(asks.map(spokenYes)).toEqual(asks.map(() => ({ first: 'continue', yes: 'reply', saved: [] })));
  expect(spoken('not a')).toEqual({ kind: 'reply', saved: [] });
  expect(spoken('a and b').kind).toBe('reply');
  expect(spoken('I think is or am').kind).toBe('reply');
  expect(mathKit.resolveTurn('用加法还是减法', 1).kind).toBe('continue');
  expect(mathSaved).toEqual([]);
  expect(spoken(`${asks[0]} 下一题`).saved).toEqual([]);
  expect(await Promise.all(asks.map(checked))).toEqual(asks.map(() => ({ saved: [], asked: true })));
  expect((await checked('not a')).asked).toBe(false);
});

it('ASK: which word to choose is a method question, not the answer is', { meta: { guards: ['R341.21'] } }, async () => {
  const context = { lesson: kitLesson, turns: [] };
  const asks = ['which word should I choose, is?', '写哪个字，is？'] as const;
  expect(asks.map((text) => kindOf(assessTurn(context, text, 1)))).toEqual(asks.map(() => 'none'));
  expect(asks.map(spoken)).toEqual(asks.map(() => ({ kind: 'continue', saved: [] })));
  expect(await Promise.all(asks.map(checked))).toEqual(asks.map(() => ({ saved: [], asked: true })));
});

it('ASK: overlapping typed replies append to the latest six lesson turns', { meta: { guards: ['R341.7'] } }, async () => {
  const h = await openOverlap();
  const prior = ['one', 'two', 'three', 'four', 'five', 'six'];
  try {
    await prior.reduce(async (pending, q) => { await pending; expect((await h.ask(q)).statusCode).toBe(200); }, Promise.resolve());
    const first = h.ask('first request?').then((res) => res.statusCode);
    await h.entered.promise;
    expect((await h.ask('second request?')).statusCode).toBe(200);
    h.resume.resolve();
    expect(await first).toBe(200);
    expect(h.lookup(h.id)?.turns.map((t) => t.question)).toEqual([...prior.slice(2), 'second request?', 'first request?']);
  } finally { h.resume.resolve(); await done(h.app, h.db); }
});
