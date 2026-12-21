import { it, expect } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeVoice } from '../voice/fake-provider';
import { fakeProvider } from '../brain/fake';

const setup = async (replies: string[]) => {
  const db = openDb(':memory:');
  const provider = fakeProvider(replies);
  const voice = fakeVoice();
  const app = await buildServer({ db, voice: () => voice.provider, config: testConfig({}), pickBrain: () => ({ missing: 'X' }),
    brainFor: () => ({ provider, effort: 'off' }) });
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  return { db, provider, app, post, voice };
};

const entry = { subject: 'math', topic: '凑十法', state: 'learned', note: '先摆十格框' };

it('updates knowledge without changing accuracy and consults it before explaining', async () => {
  const { db, provider, app, post } = await setup(['{"items":[{"i":0,"hint_zh":"先看十格框？"}]}']);
  expect((await post('/api/knowledge', { ...entry, state: 'review' })).statusCode).toBe(200);
  await post('/api/knowledge', entry);
  await post('/api/knowledge', { ...entry, subject: 'english', topic: 'polite', note: 'another subject' });
  expect((await app.inject('/api/knowledge')).json().entries).toHaveLength(2);
  expect((await post('/api/knowledge', { ...entry, topic: ' ' })).statusCode).toBe(400);
  expect((await post('/api/knowledge', { ...entry, state: 'unknown', suggested: true })).json().state).toBe('learned');
  await post('/api/explain', { subject: 'math', worksheetId: 'x', items: [{ question: '8+4', student: '10', correct: '12' }] });
  expect(provider.calls[0].prompt).toContain(entry.note);
  expect(provider.calls[0].prompt).not.toContain('another subject');
  expect(db.prepare('SELECT count(*) AS n FROM attempts').get()).toMatchObject({ n: 0 });
  await app.close();
  db.close();
});

const lesson = {
  subject: 'english', sentence: 'Match the word.', keywords: [{ word: 'Match', meaning: '配对' }],
  meaning: '把单词和意思连起来。', prompt: '你想先看哪个词？', options: ['h. toys you can build with', 'c. not kind'],
};

it('reads once, keeps printed choices and prior turns, and saves a help request once in learning history', async () => {
  const { post, provider, db, app } = await setup([JSON.stringify(lesson), '{"reply":"build 是搭建。你会搭什么？"}']);
  const result = await post('/api/read', { image: 'photo', focus: '第1题' });
  expect(result.statusCode).toBe(200);
  const { subject, ...question } = lesson; // a flat one-question reply is question 1 (D66)
  expect(result.json()).toMatchObject({ subject, questions: [{ n: 1, ...question }] });
  expect(result.json().questions[0]).not.toHaveProperty('answer');
  const { id } = result.json();
  await post('/api/read/ask', { id, question: 'build 是什么意思？' });
  await post('/api/read/ask', { id, question: '再举个例子' });
  expect(provider.calls[0].prompt).toContain('第1题');
  expect(provider.calls[2].images).toBeUndefined();
  expect(provider.calls[2].prompt).toContain('h. toys you can build with');
  expect(provider.calls[2].prompt).toContain('你会搭什么');
  expect((await post('/api/read/ask', { id: 'other', question: 'hi' })).statusCode).toBe(404);
  expect((await post('/api/read/review', { id, n: 1 })).statusCode).toBe(200);
  expect(db.prepare('SELECT student, question FROM attempts').all()).toEqual([{ student: '', question: lesson.sentence }]);
  expect(db.prepare('SELECT * FROM knowledge').all()).toEqual([]);
  await app.close();
  db.close();
});

it('reading.receipt.source: a review that records nothing is an explicit retryable failure, never saved: true', async () => {
  const { post, db, app } = await setup([JSON.stringify(lesson)]);
  const { id } = (await post('/api/read', { image: 'photo' })).json();
  const first = await post('/api/read/review', { id, n: 1 });
  expect(first.json()).toMatchObject({ saved: true, id, mistake: { status: 'review', n: 1, question: lesson.sentence } });
  db.exec('INSERT INTO deleted_attempts(id) SELECT id FROM attempts'); // the session attempt is gone: nothing can be recorded
  const lost = await post('/api/read/review', { id, n: 1 });
  expect(lost.statusCode).toBe(409);
  expect(lost.json()).toEqual({ saved: false, code: 'not_recorded', retryable: true });
  await app.close();
  db.close();
});

it('accepts an English lesson without keywords and rejects an unreadable page', async () => {
  const { post, app, db } = await setup([JSON.stringify({ ...lesson, keywords: [] }), '{"unreadable":true}']);
  expect((await post('/api/read', { image: 'photo' })).statusCode).toBe(200);
  expect((await post('/api/read', { image: 'photo' })).statusCode).toBe(502);
  await app.close();
  db.close();
});

it('retries a truncated matching lesson before showing it and reads the second option without solving', async () => {
  const { post, app, db, provider } = await setup([JSON.stringify({ ...lesson, options: [], prompt: '你觉得它大概是' }), JSON.stringify(lesson)]);
  const result = (await post('/api/read', { image: 'photo' })).json();
  expect(result.questions[0].options).toEqual(lesson.options);
  const turn = await post('/api/read/ask', { id: result.id, question: '右边第二个选项是什么？' });
  expect(turn.json().reply).toBe('c. not kind。你想先读哪个词？');
  expect(provider.calls).toHaveLength(2);
  await app.close();
  db.close();
});

it('limits a word-meaning question to its source line so other answers cannot leak', async () => {
  const { post, provider, db, app } = await setup([JSON.stringify({ ...lesson, sentence: 'Match the word. 1. blocks' }), '{"reply":"build 是搭建。你会搭什么？"}']);
  const { id } = (await post('/api/read', { image: 'photo' })).json();
  await post('/api/read/ask', { id, question: '这里的 build 是什么意思？' });
  expect(provider.calls[1].prompt).toContain('toys you can build with');
  expect(provider.calls[1].prompt).not.toContain('blocks');
  await app.close();
  db.close();
});

it('retries an unfinished answer instead of displaying a fragment', async () => {
  const { post, db, app } = await setup([JSON.stringify(lesson), '{"reply":"build 就是"}', '{"reply":"build 是搭建。你能搭一座桥吗？"}']);
  const { id } = (await post('/api/read', { image: 'photo' })).json();
  expect((await post('/api/read/ask', { id, question: 'build 是什么意思？' })).json().reply).toContain('搭建');
  await app.close(); db.close();
});

it('starts a voice follow-up with the same choices, prior text question and saved methods; its only tool is check_answer (D69)', async () => {
  const { app, post, db, voice } = await setup([JSON.stringify(lesson), '{"reply":"试试画一条线好吗？"}']);
  await post('/api/knowledge', { subject: 'english', topic: 'Match', note: '用卡片配对', state: 'learned' });
  const { id } = (await post('/api/read', { image: 'photo' })).json();
  await post('/api/read/ask', { id, question: '可以用铅笔吗？' });
  const socket = await app.injectWS('/ws/voice?reading=' + id, { headers: { host: 'localhost' } });
  try {
    const session = voice.opened[0];
    expect(session.instructions).toContain('h. toys you can build with');
    expect(session.instructions).toContain('可以用铅笔吗');
    expect(session.instructions).toContain('用卡片配对');
    expect(session.tools?.map((t) => t.name)).toEqual(['check_answer']); // no grading, practice or photo tools
    expect(session.instructions).not.toContain('"answer"'); // the key stays on the server
  } finally { socket.terminate(); await app.close(); db.close(); }
});

it('D69: the text follow-up checks her answer for the question she is on', async () => {
  const two = { subject: 'english', points: [], questions: [
    { n: 1, sentence: "My father's father is my ___.", options: ['sister', 'grandfather', 'uncle'], keywords: [{ word: 'father', meaning: '爸爸' }], meaning: '爸爸的爸爸', prompt: '选哪个？', answer: 'grandfather', kind: 'choose' },
    { n: 2, sentence: "My father's sister is my ___.", options: ['aunt', 'uncle'], keywords: [], meaning: '爸爸的姐妹', prompt: '选哪个？', answer: 'aunt', kind: 'choose' }] };
  const { post, provider, app, db } = await setup([JSON.stringify(two), '{"reply":"Not quite. Do you understand?"}']);
  const { id } = (await post('/api/read', { image: 'photo' })).json();
  expect((await post('/api/read/ask', { id, n: 2, question: 'uncle 对吗？' })).statusCode).toBe(200);
  expect(provider.calls[1].prompt).toMatch(/第 2 题[^\n]*代码已经核对[^\n]*"right":false/);
  await app.close(); db.close();
});

it('F4 (R61): the knowledge boxes on the page come back as points, are asked for in the prompt, and are optional', async () => {
  const points = [{ text: '知识点总结 Where are you from? → I am from + 国家', explain: '别人问你从哪里来，就用 I am from 加国家来回答。' }];
  const { post, provider, app, db } = await setup([JSON.stringify({ ...lesson, points }), JSON.stringify(lesson)]);
  const read = await post('/api/read', { image: 'photo', focus: '' });
  expect(read.json()).toMatchObject({ points });
  expect(provider.calls[0].prompt).toMatch(/知识点总结[^\n]*解题方法提示[^\n]*points/);
  expect((await post('/api/read', { image: 'photo', focus: '' })).json()).toMatchObject({ points: [] });
  await app.close();
  db.close();
});

it('R77 voice help follows the active question and a correction preserves the first try', async () => {
  const second = { ...lesson, sentence: 'Jack is my ___.', options: ['uncle', 'cousin'], kind: 'choose', answer: 'cousin' };
  const { app, db, post, voice } = await setup([JSON.stringify({subject:'english', questions:[lesson,second]})]);
  const { id } = (await post('/api/read', { image: 'photo' })).json();
  const socket = await app.injectWS('/ws/voice?reading=' + id, { headers: { host: 'localhost' } });
  try {
    socket.send(JSON.stringify({type:'focus',n:2}));
    socket.send(Buffer.from([1,2]));
    await expect.poll(() => voice.audio.length).toBe(1);
    voice.emit().userText?.("I don't understand", true);
    const rows = () => db.prepare('SELECT question,student,correct FROM attempts').all();
    expect(rows()).toEqual([{question:second.sentence,student:'',correct:'cousin'}]);
    for (const answer of second.options) {
      voice.emit().toolCalls?.([{name:'check_answer',callId:answer,args:{n:2,answer}}]);
    }
    expect(rows()).toEqual([{question:second.sentence,student:'uncle',correct:'cousin'}]);
  } finally { socket.terminate(); await app.close(); db.close(); }
});

it('auto-adds wrong answers with mistake metadata on /api/read/ask and emits mistakeSaved + auto/video tools on /ws/voice', async () => {
  const two = { subject: 'english', points: [], questions: [
    { n: 1, sentence: 'Mum: Is Grandpa in the garden? Ben: ___', options: ["No, he isn't.", 'Yes, I am.'], meaning: '爷爷在花园里吗？', prompt: '选哪个？', answer: "No, he isn't.", kind: 'choose' },
    { n: 2, sentence: 'Tom: Do you have a sister? Amy: ___', options: ['Yes, I do.', 'Yes, I am.'], meaning: '你有姐妹吗？', prompt: '选哪个？', answer: 'Yes, I do.', kind: 'choose' },
  ] };
  const { app, db, post, voice } = await setup([JSON.stringify(two), '{"reply":"Not quite. Do you understand?"}']);
  const { id } = (await post('/api/read', { image: 'photo' })).json();
  const askRes = (await post('/api/read/ask', { id, n: 1, question: 'Yes, I am.' })).json();
  expect(askRes.mistake).toMatchObject({ saved: true, updated: false, failCount: 1, n: 1 });

  const socket = await app.injectWS('/ws/voice?reading=' + id + '&q=2&auto=1', { headers: { host: 'localhost' } });
  const received: Record<string, unknown>[] = [];
  socket.on('message', (buf) => { try { received.push(JSON.parse(buf.toString())); } catch { /* audio */ } });
  try {
    expect(voice.opened[0].tools?.map((t) => t.name)).toEqual(['check_answer', 'next_question']);
    voice.emit().toolCalls?.([{ name: 'check_answer', callId: 'c2', args: { n: 2, answer: 'Yes, I am.' } }]);
    await expect.poll(() => received.some((m) => m.type === 'mistakeSaved')).toBe(true);
    expect(received.find((m) => m.type === 'mistakeSaved')).toMatchObject({ saved: true, failCount: 1, n: 2 });
  } finally { socket.terminate(); await app.close(); db.close(); }
});

it('saves a direct spoken wrong answer in 拍照读题 voice to 错题库 (attempts) even without check_answer tool call and never to 知识库', async () => {
  const one = { subject: 'english', points: [], questions: [
    { n: 1, sentence: 'Mum: Is Grandpa in the garden? Ben: ___', options: ["No, he isn't.", 'Yes, I am.'], meaning: '爷爷在花园里吗？', prompt: '选哪个？', answer: "No, he isn't.", kind: 'choose' },
  ] };
  const { app, db, post, voice } = await setup([JSON.stringify(one)]);
  const { id } = (await post('/api/read', { image: 'photo' })).json();
  const socket = await app.injectWS('/ws/voice?reading=' + id + '&q=1', { headers: { host: 'localhost' } });
  const received: Record<string, unknown>[] = [];
  socket.on('message', (buf) => { try { received.push(JSON.parse(buf.toString())); } catch { /* audio */ } });
  try {
    expect(voice.opened).toHaveLength(1);
    // Child speaks a wrong option directly; model replies verbally without calling check_answer
    voice.emit().userText?.('Yes, I am', true);
    voice.emit().botText?.("Not quite, Grandpa is a he. Do you understand?", true);
    await expect.poll(() => received.some((m) => m.type === 'mistakeSaved')).toBe(true);
    expect(received.find((m) => m.type === 'mistakeSaved')).toMatchObject({ saved: true, failCount: 1, n: 1 });
    expect(db.prepare('SELECT question, student, is_right FROM attempts').all()).toEqual([
      { question: one.questions[0].sentence, student: 'Yes, I am.', is_right: 0 },
    ]);
    expect(db.prepare('SELECT * FROM knowledge').all()).toEqual([]);
  } finally { socket.terminate(); await app.close(); db.close(); }
});

it('F3/F4: real /ws/voice resolves navigation, decline, retry, confirmation, focus invalidation and stale tools before writing attempts', async () => {
  const sheet = { subject: 'english', points: [], questions: [
    { label: '1', kind: 'fill', sentence: 'Mia likes oranges. What fruit does Mia like? ____', options: [], meaning: '米娅喜欢什么水果？', prompt: '填什么？', answer: 'orange', evidence: 'Mia likes oranges' },
    { label: '2', kind: 'choose', sentence: 'Is Grandpa in the garden?', options: ['Yes', 'No'], meaning: '爷爷在花园里吗？', prompt: '选哪个？', answer: 'Yes' },
    { label: '3', kind: 'fill', sentence: 'Look and complete: sou___', options: [], meaning: '补全单词 soup', prompt: '缺哪个字母？', answer: 'p', accepted: ['soup'], evidence: 'soup' },
  ] };
  const { app, db, post, voice } = await setup([
    JSON.stringify(sheet),
    JSON.stringify({ reply: 'What is your answer?' }),
    JSON.stringify({ reply: 'What is your answer?' }),
    JSON.stringify({ reply: 'What is your answer?' }),
  ]);
  const { id } = (await post('/api/read', { image: 'photo' })).json();
  const socket = await app.injectWS(`/ws/voice?reading=${id}&q=1&auto=1`, { headers: { host: 'localhost' } });
  const received: Record<string, unknown>[] = [];
  socket.on('message', (buf) => { try { received.push(JSON.parse(buf.toString())); } catch { /* audio */ } });
  const attempts = () => db.prepare('SELECT question, student, correct, is_right FROM attempts').all();
  try {
    // 1. Orange (correct) -> Yes. advances to Q2 with ZERO mistakes written;
    //    duplicate final "Yes." before Q2 finishes reading also creates ZERO mistakes, ZERO extra bot replies, and does NOT jump to Q3!
    voice.emit().userText?.('Orange', true);
    voice.emit().userText?.('Yes.', true);
    await expect.poll(() => received.some((m) => m.type === 'show' && m.view === 'nextQuestion' && m.n === 2)).toBe(true);
    const botCountAfterMove = received.filter((m) => m.type === 'botText').length;
    voice.emit().userText?.('Yes.', true);
    expect(received.filter((m) => m.type === 'show' && m.view === 'nextQuestion')).toHaveLength(1);
    expect(received.filter((m) => m.type === 'botText')).toHaveLength(botCountAfterMove);
    expect(attempts()).toEqual([]);

    // Text /api/read/ask with "Yes.", "skip", "next one" on fill Q1 creates ZERO mistakes
    for (const nav of ['Yes.', 'skip', 'next one']) {
      const res = await post('/api/read/ask', { id, n: 1, question: nav });
      expect(res.statusCode).toBe(200);
    }
    expect(attempts()).toEqual([]);

    // 2. Manual focus back to Q1 -> answer Orange -> manual focus to Q2 (Yes/No exercise) -> "Yes" must grade Q2, NOT jump to Q3!
    socket.send(JSON.stringify({ type: 'focus', n: 1 }));
    await new Promise((r) => setTimeout(r, 15));
    voice.emit().userText?.('Orange', true);
    socket.send(JSON.stringify({ type: 'focus', n: 2 }));
    await new Promise((r) => setTimeout(r, 15));
    const movesBefore = received.filter((m) => m.type === 'show' && m.view === 'nextQuestion').length;
    voice.emit().userText?.('Yes', true);
    expect(received.filter((m) => m.type === 'show' && m.view === 'nextQuestion')).toHaveLength(movesBefore);
    expect(attempts()).toEqual([]);

    // 3. Decline "No" after Q2 praise -> stays on Q2, ZERO mistakes
    voice.emit().userText?.('No', true);
    expect(received.filter((m) => m.type === 'show' && m.view === 'nextQuestion')).toHaveLength(movesBefore);
    expect(attempts()).toEqual([]);

    // 4. Clear skip "skip" -> moves to Q3 with ZERO mistakes
    voice.emit().userText?.('skip', true);
    await expect.poll(() => received.some((m) => m.type === 'show' && m.view === 'nextQuestion' && m.n === 3)).toBe(true);
    expect(attempts()).toEqual([]);

    // 5. Stale check_answer targeting Q1 while focused on Q3 is ignored (does not write Q1)
    voice.emit().toolCalls?.([{ callId: 'stale-q1', name: 'check_answer', args: { n: 1, answer: 'apple' } }]);
    await new Promise((r) => setTimeout(r, 15));
    expect(attempts()).toEqual([]);

    // 6. Uncertain "bee" on Q3 -> asks confirmation, ZERO mistakes; "No" clears it, ZERO mistakes;
    //    then "bee" -> "Yes" confirms the miss for "bee" (NOT "Yes"!)
    voice.emit().userText?.('bee', true);
    expect(attempts()).toEqual([]);
    voice.emit().userText?.('No', true);
    expect(attempts()).toEqual([]);
    voice.emit().userText?.('bee', true);
    expect(attempts()).toEqual([]);
    voice.emit().userText?.('Yes', true);
    expect(attempts()).toEqual([{ question: 'Look and complete: sou___', student: 'bee', correct: 'p', is_right: 0 }]);
  } finally { socket.terminate(); await app.close(); db.close(); }
});

it('F4: accepting a math retry prompt ("好") stays on the same question with zero misses', async () => {
  const mathSheet = { subject: 'math', points: [], questions: [
    { label: '1', kind: 'fill', sentence: '8 + 5 = ___', options: [], meaning: '八加五等于几？', prompt: '等于几？', answer: '13', check: { kind: 'arith', expr: '8+5' } },
    { label: '2', kind: 'fill', sentence: '9 + 2 = ___', options: [], meaning: '九加二等于几？', prompt: '等于几？', answer: '11', check: { kind: 'arith', expr: '9+2' } },
  ] };
  const { app, db, post, voice } = await setup([JSON.stringify(mathSheet)]);
  const { id } = (await post('/api/read', { image: 'photo' })).json();
  const socket = await app.injectWS(`/ws/voice?reading=${id}&q=1&auto=1`, { headers: { host: 'localhost' } });
  const received: Record<string, unknown>[] = [];
  socket.on('message', (buf) => { try { received.push(JSON.parse(buf.toString())); } catch { /* audio */ } });
  try {
    voice.emit().userText?.('12', true);
    voice.emit().userText?.('好', true);
    await new Promise((r) => setTimeout(r, 15));
    expect(received.filter((m) => m.type === 'show' && m.view === 'nextQuestion')).toHaveLength(0);
    expect(db.prepare('SELECT student, correct, is_right FROM attempts').all()).toEqual([
      { student: '12', correct: '13', is_right: 0 },
    ]);
  } finally { socket.terminate(); await app.close(); db.close(); }
});

it('Cycle 2 F3/Gap3: duplicate final Yes suppresses provider botText/toolCalls on Yes/No Q2, missing final does nothing, and reconnect starts clean at Q2', async () => {
  const sheet = { subject: 'english', points: [], questions: [
    { label: '1', kind: 'fill', sentence: 'Mia likes oranges. What fruit does Mia like? ____', options: [], meaning: '米娅喜欢什么水果？', prompt: '填什么？', answer: 'orange', evidence: 'Mia likes oranges' },
    { label: '2', kind: 'choose', sentence: 'Is Grandpa in the garden?', options: ['A. Yes', 'B. No'], meaning: '爷爷在花园里吗？', prompt: '选哪个？', answer: 'B. No' },
  ] };
  const { app, db, post, voice } = await setup([JSON.stringify(sheet)]);
  const { id } = (await post('/api/read', { image: 'photo' })).json();
  const s1 = await app.injectWS(`/ws/voice?reading=${id}&q=1&auto=1`, { headers: { host: 'localhost' } });
  const received1: Record<string, unknown>[] = [];
  s1.on('message', (buf) => { try { received1.push(JSON.parse(buf.toString())); } catch { /* audio */ } });
  const attempts = () => db.prepare('SELECT question, student, correct, is_right FROM attempts').all();
  try {
    // Missing final (interim only) produces zero grading, zero moves, zero attempts
    voice.emit().userText?.('Orange', false);
    expect(received1.filter((m) => m.type === 'show' && m.view === 'nextQuestion')).toHaveLength(0);
    expect(attempts()).toEqual([]);

    // Orange -> Yes. advances to Q2; duplicate final "Yes." arriving before Q2 finishes reading (before audioDone)
    // must suppress provider botText & check_answer with zero mistakes written
    voice.emit().userText?.('Orange', true);
    voice.emit().userText?.('Yes.', true);
    voice.emit().userText?.('Yes.', true);
    voice.emit().botText?.('Not quite, No is right.', true);
    voice.emit().toolCalls?.([{ callId: 'dup-yes-tool', name: 'check_answer', args: { n: 2, answer: 'Yes' } }]);
    await expect.poll(() => received1.some((m) => m.type === 'show' && m.view === 'nextQuestion' && m.n === 2)).toBe(true);
    await new Promise((r) => setTimeout(r, 25));
    expect(received1.filter((m) => m.type === 'botText' && String(m.text).includes('Not quite'))).toHaveLength(0);
    expect(received1.filter((m) => m.type === 'show' && m.view === 'nextQuestion')).toHaveLength(1);
    expect(attempts()).toEqual([]);
  } finally { s1.terminate(); }

  // Reconnect at q=2 starts clean with no stale prompt from Q1; "Yes" grades Q2 as wrong (B. No) without jumping
  const s2 = await app.injectWS(`/ws/voice?reading=${id}&q=2&auto=1`, { headers: { host: 'localhost' } });
  const received2: Record<string, unknown>[] = [];
  s2.on('message', (buf) => { try { received2.push(JSON.parse(buf.toString())); } catch { /* audio */ } });
  try {
    voice.emit().userText?.('No', true);
    await expect.poll(() => received2.some((m) => m.type === 'botText')).toBe(true);
    expect(received2.filter((m) => m.type === 'show' && m.view === 'nextQuestion')).toHaveLength(0);
    expect(attempts()).toEqual([]);
  } finally { s2.terminate(); await app.close(); db.close(); }
});

it('figure.attach: review and ask accept an explicit missing marker and record the known visual question as missing', async () => {
  const { post, db, app } = await setup([JSON.stringify(lesson), JSON.stringify(lesson), '{"reply":"我们一起看？"}']);
  const a = (await post('/api/read', { image: 'photo' })).json().id as string;
  expect((await post('/api/read/review', { id: a, n: 1, figure: { missing: true } })).statusCode).toBe(200);
  const b = (await post('/api/read', { image: 'photo-two' })).json().id as string;
  expect((await post('/api/read/ask', { id: b, question: '帮帮我，我不会', n: 1, figure: { missing: true } })).statusCode).toBe(200);
  expect(db.prepare('SELECT missing, figure_id FROM attempt_figures').all()).toEqual([{ missing: 1, figure_id: null }, { missing: 1, figure_id: null }]);
  const bad = await post('/api/read/review', { id: a, n: 1, figure: { missing: false } });
  expect(bad.statusCode).toBe(400);
  await app.close();
  db.close();
});

it('T107 review #5: each recognition has its own lesson id, but the same photo bytes give the same source identity and another photo another', async () => {
  const { post, app, db } = await setup([JSON.stringify(lesson), JSON.stringify(lesson), JSON.stringify(lesson)]);
  const [a, b, c] = [await post('/api/read', { image: 'photo' }), await post('/api/read', { image: 'photo' }), await post('/api/read', { image: 'other' })].map(r => r.json());
  expect(a.id).not.toBe(b.id);
  expect(a.source).toMatch(/^[0-9a-f]{64}$/);
  expect(b.source).toBe(a.source);
  expect(c.source).not.toBe(a.source);
  await app.close();
  db.close();
});
