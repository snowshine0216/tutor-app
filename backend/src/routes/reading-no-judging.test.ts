import { expect, it } from 'vitest';
import { parseRaw } from '../voice/relay-turn-fixtures';
import { done, listen, setup } from './learning-support';

const WRITE = "Okay, write it down! We'll check when the page is done.";
const CHECK = "Let's finish this page first, then check it together, okay?";
const KEY = 'tongue';
const page = { subject: 'english', questions: [
  { kind: 'fill', sentence: 'Write the missing letter. cu_.', answer: 'p', evidence: 'cup', meaning: '补全单词。', prompt: '请补字母？' },
  { kind: 'fill', sentence: 'What do you taste with? I taste with my ___.', answer: KEY, meaning: '这题在问你用什么尝味道。', prompt: '你想填什么？' },
  { kind: 'choose', sentence: 'Choose the matching phrase.', options: ['a. How do you do?', 'b. Fine, thanks!'],
    answer: 'b. Fine, thanks!', meaning: '选对应的句子。', prompt: '应该选哪句？' },
] };

const open = async () => {
  const h = await setup([JSON.stringify(page), '{"reply":"Before means earlier. Do you understand?"}']);
  const { id } = (await h.post('/api/read', { image: 'synthetic' })).json();
  return { ...h, id, ask: (question: string) => h.post('/api/read/ask', { id, n: 1, question }) };
};

it('typed reading acknowledges both guesses, defers checking and moves without saving', { meta: { guards: ['R373.1'] } }, async () => {
  const h = await open();
  try {
    expect((await h.ask('p')).json()).toEqual({ reply: WRITE, features: { figures: false } });
    expect((await h.ask('x')).json()).toEqual((await h.ask('p')).json());
    expect((await h.ask('这个答案对吗')).json().reply).toBe(CHECK);
    expect((await h.ask('5，下一题')).json()).toMatchObject({ nextN: 2 });
    expect(h.db.prepare('SELECT * FROM attempts').all()).toEqual([]);
  } finally { await done(h.app, h.db); }
});

it('reading voice session omits checking and keys, including unsolicited tool calls', { meta: { guards: ['R373.2'] } }, async () => {
  const h = await open();
  await h.post('/api/read/ask', { id: h.id, n: 2, question: KEY });
  const { socket } = await listen(h.app, '/ws/voice?reading=' + h.id + '&q=1&auto=1');
  try {
    await expect.poll(() => h.voice.opened.length).toBe(1);
    const session = h.voice.opened[0];
    expect(session.tools?.map(t => t.name)).toEqual(['get_method', 'next_question']);
    expect(session.instructions).not.toMatch(/check_answer|tongue|"answer(?:Spec)?"|What is your answer/);
    const calls = ['check_answer', 'get_method'].map(name => ({ callId: name, name, args: { n: 2, answer: 'x' } }));
    h.voice.emit().toolCalls?.(calls);
    await expect.poll(() => parseRaw(h.voice.raw)).toEqual([
      { callId: 'check_answer', output: { error: 'unknown tool' } },
      { callId: 'get_method', output: { n: 2, notes: [], next: expect.stringContaining('不核对也不透露答案') } },
    ]);
    expect(JSON.stringify(h.voice.raw)).not.toMatch(/tongue|correct_answer|"right"|"checked":true/);
    expect(h.db.prepare('SELECT * FROM attempts').all()).toEqual([]);
  } finally { socket.terminate(); await done(h.app, h.db); }
});

it('spoken missing letters and answer checks use neutral lines before explicit navigation', { meta: { guards: ['R373.3'] } }, async () => {
  const h = await open();
  const { socket, received } = await listen(h.app, '/ws/voice?reading=' + h.id + '&q=1&auto=1');
  const turn = async (text: string, reply: string) => {
    const before = h.voice.said.length;
    h.voice.emit().userText?.(text, true);
    await expect.poll(() => h.voice.said.slice(before)).toEqual([reply]);
    await expect.poll(() => received.some(m => m.type === 'botText' && m.text === reply)).toBe(true);
  };
  try {
    await expect.poll(() => h.voice.opened.length).toBe(1);
    await turn('p', WRITE + ' Shall we look at the next question?');
    await turn('x', WRITE + ' Shall we look at the next question?');
    await turn('is it grandfather?', CHECK);
    await turn('5，下一题', 'Question two. What do you taste with? I taste with my blank.');
    expect(h.db.prepare('SELECT * FROM attempts').all()).toEqual([]);
  } finally { socket.terminate(); await done(h.app, h.db); }
});

it('typed reading keeps word help separate from attempts', { meta: { guards: ['R373.4'] } }, async () => {
  const h = await open();
  try {
    expect((await h.ask('before 是什么意思？')).json().reply).toBe('Before means earlier. Do you understand?');
    expect(h.provider.calls[1].prompt).toContain('解释 “before”');
    expect(h.db.prepare('SELECT * FROM attempts').all()).toEqual([]);
  } finally { await done(h.app, h.db); }
});

it('printed option help reads the requested row and question-shaped choices get the same receipt', { meta: { guards: ['R373.5'] } }, async () => {
  const h = await open();
  const ask = (question: string) => h.post('/api/read/ask', { id: h.id, n: 3, question });
  try {
    expect((await ask('右边第一个选项原文是什么？')).json().reply).toBe('a. How do you do?。你想先读哪个词？');
    expect((await ask('How do you do?')).json().reply).toBe(WRITE);
    expect((await ask('Fine, thanks!')).json().reply).toBe(WRITE);
    expect(h.provider.calls).toHaveLength(1);
  } finally { await done(h.app, h.db); }
});

it('the voice session keeps the typed turns, and hears a repeat or a refusal to skip', { meta: { guards: ['R373.9'] } }, async () => {
  const h = await open();
  await h.ask('可以用铅笔吗？');
  const { socket, received } = await listen(h.app, '/ws/voice?reading=' + h.id + '&q=1&auto=1');
  try {
    await expect.poll(() => h.voice.opened.length).toBe(1);
    expect(h.voice.opened[0].instructions).toContain('可以用铅笔吗');
    for (const text of ['再说一遍', 'say it again']) {
      const before = h.voice.said.length;
      h.voice.emit().userText?.(text, true);
      await expect.poll(() => h.voice.said.slice(before).join()).toContain('cu_');
    }
    h.voice.emit().userText?.('不要跳过', true);
    h.voice.emit().userText?.('x', true);
    await expect.poll(() => h.voice.said.at(-1)).toContain(WRITE);
    expect(received.filter(m => m.type === 'show' && m.view === 'nextQuestion')).toEqual([]);
    expect((await h.ask('不要跳过')).json().nextN).toBeUndefined();
  } finally { socket.terminate(); await done(h.app, h.db); }
});

it('the photo prompt carries the question she asked to read', { meta: { guards: ['R373.11'] } }, async () => {
  const h = await setup([JSON.stringify(page)]);
  await h.post('/api/read', { image: 'synthetic', focus: '第1题' });
  expect(h.provider.calls[0].prompt).toContain('第1题');
  await done(h.app, h.db);
});
