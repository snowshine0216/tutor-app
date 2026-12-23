import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import type { AttemptInput, GradedItem } from '@tutor/shared';
import { parseServerEvent, type ToolCall } from '../seeduplex/events';
import type { PracticeSet } from '../../brain/practice';
import type { PracticeSource } from '../../brain/prompts';
import { summarize } from '../../memory/summary';
import { makeTools, type ToolDeps } from './runner';
import { optionSaid } from './said';

const fixtureCall = (): ToolCall[] => {
  const lines = readFileSync(new URL('../seeduplex/__fixtures__/spike-session.jsonl', import.meta.url), 'utf8').split('\n');
  const ev = parseServerEvent(lines.find((l) => l.includes('function_call_arguments.done')) ?? '');
  if (ev.kind !== 'toolCalls') throw new Error('fixture has no tool call');
  return ev.calls;
};

const item = (q: string, expr: string, ans: string, conf = 0.95): GradedItem =>
  ({ question: q, student_answer: ans, read_confidence: conf, correct_answer: '', is_correct: true, check: { kind: 'arith', expr }, skill: '加法' });
const sheet = { worksheetId: 'w1', subject: 'math', title: '口算', items: [item('8+5=', '8+5', '12'), item('9+4=', '9+4', '13', 0.4)], skipped: [] };
const pset: PracticeSet = {
  setId: 'p1', subject: 'math', skill: '加法', tip: null, model: 'm',
  items: [{ level: 1, q_zh: '2+3=', q_en: '', answer: '5', check: { kind: 'arith', expr: '2+3' }, choices: [] }],
};

const harness = (browserReply: unknown = { ok: true, sheet }, heard = '') => {
  const saved: AttemptInput[][] = []; const shown: object[] = []; const asked: string[] = []; const made: PracticeSource[] = []; const explained: string[][] = [];
  const deps: ToolDeps = {
    askBrowser: async (callId, name) => { asked.push(`${name}:${callId}`); return browserReply; },
    practice: async (src) => { made.push(src); return pset; },
    learner: () => summarize([], new Date()),
    save: (list) => { saved.push(list); },
    show: (m) => { shown.push(m); },
    explain: async (_subject, items) => { explained.push(items.map((x) => x.question)); return items.map((x) => ({ explain_zh: `讲${x.question}` })); },
    heard: () => heard,
  };
  return { tools: makeTools(deps), saved, shown, asked, made, explained };
};
const call = (name: string, args: Record<string, unknown> = {}, callId = `c-${name}`): ToolCall => ({ callId, name, args });

describe('voice tool runner', () => {
  it('the recorded check_homework call asks the page for a photo and returns the sheet, readings to confirm first', async () => {
    const h = harness();
    const [r] = await h.tools.run(fixtureCall());
    expect(h.asked).toEqual(['check_homework:7dd17578-53a4-4ad7-87b8-981e6f22d3d2']);
    expect(r.callId).toBe('7dd17578-53a4-4ad7-87b8-981e6f22d3d2');
    // 8+5=12 is wrong, so it waits for her confirmation too; 9+4=13 is an unsure reading.
    expect(r.output).toMatchObject({ counts: { wrong: 0, needs_confirm: 2 }, confirm_first: [{ id: 1, read_as: '12' }, { id: 2, read_as: '13' }] });
    expect(h.shown.at(-1)).toMatchObject({ type: 'show', view: 'sheet', pending: [1, 2] });
  });
  it('a cancelled or broken photo answer becomes an error result', async () => {
    expect((await harness({ ok: false, reason: 'cancelled' }).tools.run([call('check_homework')]))[0].output)
      .toMatchObject({ error: expect.stringContaining('还没有拍') });
    expect((await harness({ nonsense: 1 }).tools.run([call('check_homework')]))[0].output).toMatchObject({ error: expect.any(String) });
  });
  it('confirmations update the sheet on screen; the sheet is saved once, on flush', async () => {
    const h = harness();
    await h.tools.run([call('check_homework')]);
    const [r] = await h.tools.run([call('record_attempt', { source: 'homework', id: 2, answer: '13' })]);
    expect(r.output).toMatchObject({ right: true, checked_by: 'calculator' });
    await h.tools.run([call('record_attempt', { source: 'homework', id: 1, answer: '12' })]);
    expect(h.shown.at(-1)).toMatchObject({ type: 'show', view: 'sheet', items: expect.any(Array), pending: [] });
    expect(h.saved).toEqual([]);
    h.tools.flush(); h.tools.flush();
    expect(h.saved).toHaveLength(1);
    expect(h.saved[0].map((a) => [a.question, a.right])).toEqual([['8+5=', false], ['9+4=', true]]);
  });
  it('make_practice from the mistake uses the checked sheet, shows the set and returns no answers', async () => {
    const h = harness();
    await h.tools.run([call('check_homework')]);
    const [r] = await h.tools.run([call('make_practice', { skill: '加法', from_mistake: true })]);
    expect(h.made[0]).toMatchObject({ subject: 'math', skill: '加法', mistakes: [{ question: '8+5=', student: '12', correct: '13' }] });
    expect(h.shown.at(-1)).toMatchObject({ type: 'show', view: 'practice', set: pset });
    expect(JSON.stringify(r.output)).not.toContain('"answer"');
    const [a] = await h.tools.run([call('record_attempt', { source: 'practice', id: 1, answer: '5' })]);
    expect(a.output).toMatchObject({ right: true });
    expect(h.saved.at(-1)).toEqual([expect.objectContaining({ source: 'practice', right: true })]);
  });
  it('a help question passed as an answer is refused and never saved (D29)', async () => {
    const h = harness();
    await h.tools.run([call('check_homework')]);
    const [r] = await h.tools.run([call('record_attempt', { source: 'homework', id: 1, answer: '这题什么意思？' })]);
    expect(r.output).toMatchObject({ not_an_answer: true, next: expect.stringContaining('提问') });
    await h.tools.run([call('make_practice', { skill: '加法' })]);
    const [p] = await h.tools.run([call('record_attempt', { source: 'practice', id: 1, answer: 'how do you say five' })]);
    expect(p.output).toMatchObject({ not_an_answer: true });
    h.tools.flush();
    expect(h.saved.flat().map((a) => a.student)).not.toContain('这题什么意思？');
    expect(h.saved.flat().some((a) => a.source === 'practice')).toBe(false);
    expect(h.shown.some((m) => (m as { view?: string }).view === 'practiceMark')).toBe(false);
  });
  it('show_writing puts a character or a word on screen and never records anything (D30)', async () => {
    const h = harness();
    const [a] = await h.tools.run([call('show_writing', { text: '树', kind: 'hanzi' })]);
    expect(a.output).toMatchObject({ shown: true, next: expect.stringContaining('笔顺') });
    expect(h.shown.at(-1)).toEqual({ type: 'show', view: 'writing', kind: 'hanzi', text: '树' });
    const [b] = await h.tools.run([call('show_writing', { text: 'apple', kind: 'word' })]);
    expect(b.output).toMatchObject({ shown: true });
    expect(h.shown.at(-1)).toEqual({ type: 'show', view: 'writing', kind: 'word', text: 'apple' });
    expect(h.saved).toEqual([]);
  });
  it('show_writing rejects text that is not 1–4 Chinese characters or one English word', async () => {
    const h = harness();
    const out = await h.tools.run([call('show_writing', { text: '树木的树怎么写', kind: 'hanzi' }, 'a'), call('show_writing', { text: 'two words', kind: 'word' }, 'b'), call('show_writing', { text: '树', kind: 'word' }, 'c')]);
    out.forEach((o) => expect(o.output).toMatchObject({ error: expect.any(String) }));
  });
  it('explains the wrong items in the background; the verdict after her confirmation carries it (D28)', async () => {
    const h = harness();
    await h.tools.run([call('check_homework')]);
    await new Promise((r) => setTimeout(r, 0));
    expect(h.explained).toEqual([['8+5=']]);
    const [r] = await h.tools.run([call('record_attempt', { source: 'homework', id: 1, answer: '12' })]);
    expect(r.output).toMatchObject({ right: false, explain: '讲8+5=' });
  });
  it('a failing explain call (even a synchronous throw) never breaks the homework check', async () => {
    const h = harness();
    const tools = makeTools({ askBrowser: async () => ({ ok: true, sheet }), practice: async () => pset, learner: () => summarize([], new Date()),
      save: () => undefined, show: () => undefined, explain: () => { throw new Error('Missing DEEPSEEK_API_KEY'); } });
    const [r] = await tools.run([call('check_homework')]);
    expect(r.output).toMatchObject({ counts: expect.any(Object) });
    await new Promise((res) => setTimeout(res, 0));
    expect(h.saved).toEqual([]);
  });
  it('an answer that is the answer key is recorded even when it sounds like a question (review: "How are you?")', { meta: { guards: ['R8.1'] } }, async () => {
    const english = { worksheetId: 'w9', subject: 'english', title: 'Greetings', items: [
      { question: 'Answer: ___ (问候)', student_answer: 'How are you?', read_confidence: 0.95, correct_answer: 'How are you?', is_correct: true, check: { kind: 'none' }, skill: '问候 Greetings' }] };
    const h = harness({ ok: true, sheet: english });
    await h.tools.run([call('check_homework')]);
    const [r] = await h.tools.run([call('record_attempt', { source: 'homework', id: 1, answer: 'How are you?' })]);
    expect(r.output).toMatchObject({ right: true });
  });
  it('record_attempt with answer null is a bad-argument error, never graded as the text "null"', async () => {
    const h = harness();
    await h.tools.run([call('check_homework')]);
    const [r] = await h.tools.run([call('record_attempt', { source: 'homework', id: 1, answer: null })]);
    expect(r.output).toMatchObject({ error: expect.stringContaining('参数') });
  });
  it('parallel calls are all answered, in order, by call id', async () => {
    const h = harness();
    const out = await h.tools.run([call('get_learner_summary', {}, 'a'), call('nope', {}, 'b'), call('record_attempt', { source: 'homework' }, 'c')]);
    expect(out.map((o) => o.callId)).toEqual(['a', 'b', 'c']);
    expect(out[0].output).toMatchObject({ total: 0 });
    expect(out[1].output).toEqual({ error: 'unknown tool nope' });
    expect(out[2].output).toMatchObject({ error: expect.stringContaining('参数') });
  });
  it('a failing tool is an error result, not a crash', async () => {
    const h = harness();
    const tools = makeTools({ ...({} as ToolDeps), askBrowser: async () => ({}), practice: async () => { throw new Error('busy'); }, learner: () => { throw new Error('db'); }, save: () => undefined, show: () => undefined });
    const out = await tools.run([call('make_practice', { skill: 'x' }), call('get_learner_summary')]);
    expect(out.map((o) => o.output)).toEqual([{ error: '出题失败了：busy' }, { error: '工具出错了：db' }]);
    expect(h.saved).toEqual([]);
  });
});

it('recalls exact right-side options across turns and drops them when the sheet changes', { meta: { guards: ['R41.2'] } }, async () => {
  const rightOptions = ['e. happy and smiling', 'h. toys you can build with', 'c. not kind'];
  const photo = { ok: true, sheet: { ...sheet, rightOptions } };
  const { tools } = harness(photo);
  expect((await tools.run([call('check_homework')]))[0].output).toMatchObject({ rightOptions });
  await tools.run([call('get_learner_summary')]);
  expect((await tools.run([call('read_sheet_text')]))[0].output).toMatchObject({ rightOptions });
  photo.sheet = { ...sheet, rightOptions: [] };
  await tools.run([call('check_homework')]);
  expect((await tools.run([call('read_sheet_text')]))[0].output).toMatchObject({ rightOptions: [] });
});

it('B3 (R49): read_sheet_text returns the printed question, its options and the knowledge boxes, verbatim', { meta: { guards: ['R49.4'] } }, async () => {
  const q = (n: number, question: string, options: string[]) => ({ n, question, options, student_answer: options[0], correct_answer: options[0], is_correct: true, check: { kind: 'none' } });
  const notes = ['知识点总结: Where are you from? → I am from + 国家', '解题方法提示: What is this?'];
  const { tools } = harness({ ok: true, sheet: { worksheetId: 'mc', subject: 'english', title: 'My school', notes, items: [
    q(1, 'A: Where are you from? B: ___', ['I am from Canada.', 'I live in China.', 'I am in the U.K.']),
    q(3, 'It is round. You can throw it. What is this?', ['A hoop.', 'A shelf.', 'A marker.']),
  ] } });
  await tools.run([call('check_homework')]);
  const all = (await tools.run([call('read_sheet_text')]))[0].output as { notes: string[]; questions: unknown[]; next: string };
  expect(all.notes).toEqual(notes);
  expect(all.questions).toHaveLength(2);
  expect(all.next).not.toMatch(/看不到|没有读到/);
  expect((await tools.run([call('read_sheet_text', { n: 3 })]))[0].output).toMatchObject({ questions: [{ n: 3, question: 'It is round. You can throw it. What is this?', options: ['A hoop.', 'A shelf.', 'A marker.'] }] });
});

it('B3 (R49): with no sheet, read_sheet_text asks her to show the photo instead of guessing', async () => {
  const { tools } = harness();
  expect((await tools.run([call('read_sheet_text')]))[0].output).toMatchObject({ questions: [], next: expect.stringMatching(/check_homework/) });
});

it('B2 (R53): make_video starts one clip for the asked topic and shows it on screen; without the toggle it is refused', { meta: { guards: ['R53.2'] } }, async () => {
  const started: string[] = []; const shown: object[] = [];
  const base = { ...({} as ToolDeps), askBrowser: async () => ({}), practice: async () => pset, learner: () => summarize([], new Date()), save: () => undefined, show: (m: object) => { shown.push(m); } };
  const on = makeTools({ ...base, video: async (topic) => { started.push(topic); return { taskId: 't1', status: 'PENDING', estimateCny: 1.5 }; } });
  expect((await on.run([call('make_video', { topic: '用积木摆一摆 8 + 5' })]))[0].output).toMatchObject({ started: true, status: 'PENDING' });
  expect(started).toEqual(['用积木摆一摆 8 + 5']);
  expect(shown).toEqual([{ type: 'show', view: 'video', topic: '用积木摆一摆 8 + 5', task: { taskId: 't1', status: 'PENDING', estimateCny: 1.5 } }]);
  expect((await makeTools(base).run([call('make_video', { topic: 'x' })]))[0].output).toMatchObject({ error: expect.stringMatching(/视频小演示/) });
});

it('review #1: a clip refused because 视频小演示 was turned off mid-conversation says so', { meta: { guards: ['R55.2'] } }, async () => {
  const base = { ...({} as ToolDeps), askBrowser: async () => ({}), practice: async () => pset, learner: () => summarize([], new Date()), save: () => undefined, show: () => undefined };
  const off = makeTools({ ...base, video: async () => { throw new Error('video_off'); } });
  expect((await off.run([call('make_video', { topic: 'x' })]))[0].output).toMatchObject({ error: expect.stringMatching(/视频小演示/) });
});

it('review #6: read_sheet_text with n null or empty reads the whole sheet, not question 0', async () => {
  const item = { n: 1, question: 'What is this?', options: ['A hoop.', 'A shelf.'], student_answer: 'A hoop.', correct_answer: 'A hoop.', is_correct: true, check: { kind: 'none' } };
  const { tools } = harness({ ok: true, sheet: { worksheetId: 'n0', subject: 'english', title: 'x', items: [item] } });
  await tools.run([call('check_homework')]);
  for (const n of [null, '']) expect((await tools.run([call('read_sheet_text', { n })]))[0].output).toMatchObject({ questions: [{ n: 1 }] });
});

it('flushing a question-only photo never saves its unanswered matching items', async () => {
  const h = harness({ ok: true, sheet: { worksheetId: 'matching-help', subject: 'english', title: 'Matching', items: [
    { question: 'blocks — match the word to its meaning', student_answer: '', correct_answer: 'h', is_correct: false, check: { kind: 'none' } },
  ] } });
  await h.tools.run([call('check_homework')]);
  await h.tools.run([call('record_attempt', { source: 'homework', id: 1, answer: 'blocks 是什么意思？' })]);
  h.tools.flush();
  expect(h.saved).toEqual([]);
});

it('a voice tool call without an answer consumes no practice tries or accuracy', async () => {
  const h = harness();
  await h.tools.run([call('make_practice', { skill: '加法' })]);
  for (let i = 0; i < 2; i++) {
    expect((await h.tools.run([call('record_attempt', { source: 'practice', id: 1, answer: ' ' })]))[0].output)
      .toMatchObject({ not_an_answer: true });
  }
  expect(h.saved).toEqual([]);
  await h.tools.run([call('record_attempt', { source: 'practice', id: 1, answer: '5' })]);
  expect(h.saved.flat()).toEqual([expect.objectContaining({ right: true })]);
});

it('does not score spoken help containing the numerical answer', async () => {
  const h = harness();
  await h.tools.run([call('make_practice', { skill: '加法' })]);
  const [r] = await h.tools.run([call('record_attempt', { source: 'practice', id: 1, answer: '为什么是5？' })]);
  expect(r.output).toMatchObject({ not_an_answer: true });
  expect(h.saved).toEqual([]);
});

describe('F7 (R58): her answer is never taken as a command', () => {
  const choiceSet: PracticeSet = { setId: 'p2', subject: 'english', skill: 'computer words', tip: null, model: 'm', items: [
    { level: 1, q_zh: '', q_en: 'Amy wants to see the next picture. What does she do?', answer: 'Click the mouse.', check: { kind: 'none' }, choices: ['Click the mouse.', 'Put on the headphones.', 'Take a photo.'] },
  ] };
  const withSet = (heard: string) => {
    const h = harness({ ok: true, sheet }, heard);
    return { ...h, run: async (c: ToolCall) => (await h.tools.run([c]))[0].output };
  };
  it('matches the current practice choices and sheet options, case and punctuation ignored', { meta: { guards: ['R58.3'] } }, async () => {
    const sheetItems = [{ question: 'Q', options: ['I am from Canada.', 'I live in China.'], student_answer: '', correct_answer: 'I am from Canada.', is_correct: false }] as GradedItem[];
    expect(optionSaid('take a photo', undefined, choiceSet)).toEqual({ source: 'practice', id: 1, option: 'Take a photo.' });
    expect(optionSaid('I live in China', sheetItems, undefined)).toEqual({ source: 'homework', id: 1, option: 'I live in China.' });
    expect(optionSaid('我拍好了，帮我看看作业', sheetItems, choiceSet)).toBeNull();
    expect(optionSaid('', sheetItems, choiceSet)).toBeNull();
  });
  it('check_homework right after she said a choice of the open practice set is refused and asks for no photo', { meta: { guards: ['R58.2'] } }, async () => {
    const asked: string[] = [];
    const tools = makeTools({
      askBrowser: async (_c, n) => { asked.push(n); return { ok: true, sheet }; },
      practice: async () => choiceSet, learner: () => summarize([], new Date()), save: () => undefined, show: () => undefined,
      heard: () => 'Take a photo.',
    });
    await tools.run([call('make_practice', { skill: 'computer words', subject: 'english' })]);
    const [r] = await tools.run([call('check_homework')]);
    expect(asked).toEqual([]);
    expect(r.output).toMatchObject({ not_a_request: true, answer_of: { source: 'practice', id: 1 }, next: expect.stringContaining('record_attempt') });
  });
  it('a real request ("帮我看看作业") still asks the page for the photo', { meta: { guards: ['R58.1'] } }, async () => {
    const h = withSet('帮我看看作业');
    await h.run(call('check_homework'));
    expect(h.asked).toHaveLength(1);
  });
});

it('H2 (R70): tool results reach the voice model with numbers in English text spelled out ("8 cards" → "eight cards")', { meta: { guards: ['R70.3'] } }, async () => {
  const q = { n: 1, question: 'Tom has 8 cards. He gives away 3. How many cards are left?', student_answer: '5', read_confidence: 0.95, correct_answer: '5', is_correct: true, check: { kind: 'none' } };
  const { tools } = harness({ ok: true, sheet: { worksheetId: 'cards', subject: 'math', title: 'Cards', items: [q] } });
  await tools.run([call('check_homework')]);
  const out = (await tools.run([call('read_sheet_text', { n: 1 })]))[0].output as { questions: Array<{ question: string }> };
  expect(out.questions[0].question).toBe('Tom has eight cards. He gives away three. How many cards are left?');
});
