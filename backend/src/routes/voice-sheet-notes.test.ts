// T128 (ONCE, SAFE): on 说话 the background explanation of a homework photo and get_method share one pick per question.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeProvider } from '../brain/fake';
import type { BrainProvider, CompleteRequest } from '../brain/types';
import { QUESTION_PICK_MS } from '../memory/question-notes';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { fakeVoice } from '../voice/fake-provider';
import { defer, parseRaw } from '../voice/relay-turn-fixtures';
import { done, listen } from './learning-support';
import { ALL, make } from './reading-notes-fixtures';

const usage = { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 };
const item = (question: string, student: string, correct: string) =>
  ({ question, student_answer: student, correct_answer: correct, is_correct: student === correct, confidence: 'high', check: { kind: 'none' } });
const sheet = (items: object[], worksheetId = 'w1') => ({ type: 'sheet', reply: { ok: true, sheet: { worksheetId, subject: 'math', title: '口算', items } } });
const EIGHT = item('8+5=', '12', '13');
const NINE = item('9+4=', '12', '13');

type Pick = (prompt: string, id: number) => Promise<number | null>;
const isPick = (c: CompleteRequest) => c.prompt.includes('Notes to choose from');

const practiceModel = (pick: Pick, calls: CompleteRequest[], ids: Map<string, number>): BrainProvider => ({
  ...fakeProvider(['']),
  complete: async (req) => {
    calls.push(req);
    const id = isPick(req) ? await pick(req.prompt, ids.get(make.topic)!) : null;
    return { text: isPick(req) ? JSON.stringify({ items: [{ i: 0, notes: id ? [id] : [] }] }) : '{"items":[]}', usage, latencyMs: 1 };
  },
});

/** pick: answers one note-pick prompt with the id of the note to use, or null. */
const setup = async (pick: Pick) => {
  const db = openDb(':memory:');
  const voice = fakeVoice();
  const calls: CompleteRequest[] = [];
  const ids = new Map<string, number>();
  const provider = practiceModel(pick, calls, ids);
  const app = await buildServer({ db, voice: () => voice.provider, config: testConfig({ TUTOR_FOLLOWUP_ENABLED: '1' }), pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ provider, effort: 'low' }) });
  for (const k of ALL) ids.set(k.topic, (await app.inject({ method: 'POST', url: '/api/knowledge', payload: k })).json().id);
  const { socket } = await listen(app, '/ws/voice');
  await expect.poll(() => voice.opened.length).toBe(1);
  const send = (m: object) => socket.send(JSON.stringify(m));
  const picks = () => calls.filter(isPick);
  const ask = (callId: string, question: string) => voice.emit().toolCalls?.([{ callId, name: 'get_method', args: { question, subject: 'math' } }]);
  const answer = (callId: string) => parseRaw(voice.raw).find((r) => r.callId === callId)?.output;
  return { picks, send, ask, answer, explained: () => calls.length - picks().length, end: async () => { socket.terminate(); await done(app, db); } };
};

const askAndTimeOut = async (h: Awaited<ReturnType<typeof setup>>) => {
  h.ask('m1', '8+5=');
  await vi.advanceTimersByTimeAsync(QUESTION_PICK_MS - 1);
  expect(h.answer('m1')).toBeUndefined();
  await vi.advanceTimersByTimeAsync(1);
  vi.useRealTimers();
  await expect.poll(() => h.answer('m1')).toHaveProperty('next');
};

const checkSlowBackground = async () => {
  const gate = defer<void>();
  const h = await setup(async (_, id) => { await gate.promise; return id; });
  try {
    h.send(sheet([EIGHT]));
    await expect.poll(() => h.picks().length).toBe(1);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    await askAndTimeOut(h);
    gate.resolve();
    await expect.poll(h.explained).toBe(1);
    h.ask('m2', '8+5=');
    await expect.poll(() => h.answer('m2')).toMatchObject({ notes: [{ topic: make.topic }] });
    expect(h.picks()).toHaveLength(1);
  } finally { await h.end(); }
};

describe('/ws/voice homework notes', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('ONCE: a homework question explained in the background is not picked again when she asks how', { meta: { guards: ['R332.1'] } }, async () => {
    const h = await setup(async (_, id) => id);
    try {
      h.send(sheet([item('1+1=', '2', '2'), EIGHT, NINE]));
      await expect.poll(h.explained).toBe(1);
      h.ask('m1', '8+5=');
      await expect.poll(() => h.answer('m1')).toMatchObject({ notes: [{ topic: make.topic }] });
      h.ask('m2', '9+4=');
      await expect.poll(() => h.answer('m2')).toMatchObject({ notes: [{ topic: make.topic }] });
      expect(h.picks()).toHaveLength(2);
    } finally { await h.end(); }
  });

  it('ONCE: the same photo sent again picks nothing again, and a question read differently gets its own pick', { meta: { guards: ['R332.2'] } }, async () => {
    const h = await setup(async (_, id) => id);
    try {
      h.send(sheet([EIGHT]));
      await expect.poll(h.explained).toBe(1);
      h.send(sheet([EIGHT]));
      await expect.poll(h.explained).toBe(2);
      expect(h.picks()).toHaveLength(1);
      h.send(sheet([NINE]));
      await expect.poll(h.explained).toBe(3);
      expect(h.picks()).toHaveLength(2);
    } finally { await h.end(); }
  });

  it('ONCE: a pick that failed in the background is tried again when she asks', { meta: { guards: ['R332.3'] } }, async () => {
    const tried: string[] = [];
    const h = await setup(async (prompt, id) => { tried.push(prompt); if (tried.length === 1) throw new Error('pick down'); return id; });
    try {
      h.send(sheet([EIGHT]));
      await expect.poll(h.explained).toBe(1);
      h.ask('m1', '8+5=');
      await expect.poll(() => h.answer('m1')).toMatchObject({ notes: [{ topic: make.topic }] });
      expect(h.picks()).toHaveLength(2);
    } finally { await h.end(); }
  });

  it('SAFE: she waits at most 4 s for a slow background pick, and gets it later without a second one', { meta: { guards: ['R332.4'] } }, checkSlowBackground);

  it('ONCE: 算式 and 答 of one word problem, the same page taken again and asking by voice make one pick', { meta: { guards: ['R332.11'] } }, async () => {
    const story = '树上有8只鸟，又飞来5只，一共有几只？';
    const steps = [{ ...item(story, '8-5=3', '8+5=13'), n: 1, part: '算式' }, { ...item(story, '3', '13'), n: 1, part: '答' }];
    const h = await setup(async (_, id) => id);
    try {
      h.ask('m0', story);
      await expect.poll(() => h.answer('m0')).toMatchObject({ notes: [{ topic: make.topic }] });
      h.send(sheet(steps));
      await expect.poll(h.explained).toBe(1);
      h.ask('m1', story);
      await expect.poll(() => h.answer('m1')).toMatchObject({ notes: [{ topic: make.topic }] });
      h.send(sheet(steps, 'w2'));
      await expect.poll(h.explained).toBe(2);
      expect(h.picks()).toHaveLength(1);
    } finally { await h.end(); }
  });

  it('ONCE: questions with the same words but other choices, and items without words, keep their own pick', { meta: { guards: ['R332.12'] } }, async () => {
    const h = await setup(async (_, id) => id);
    try {
      h.send(sheet([{ ...EIGHT, options: ['12', '13'] }, { ...EIGHT, options: ['13', '14'] }, item('3.5元', '1', '2'), item('35元', '1', '2'), item('？', '1', '2'), item('。', '1', '2')]));
      await expect.poll(h.explained).toBe(1);
      expect(h.picks()).toHaveLength(6);
    } finally { await h.end(); }
  });

  it('ONCE: a word problem with its skill is picked once for both steps, a retake and her question; asking before the photo adds one', { meta: { guards: ['R332.17'] } }, async () => {
    const story = '树上有8只鸟，又飞来5只，一共有几只？';
    const steps = ['算式', '答'].map((part) => ({ ...item(story, '3', '13'), n: 1, part, skill: '解决问题（应用题）' }));
    const h = await setup(async (_, id) => id);
    try {
      h.send(sheet(steps));
      await expect.poll(h.explained).toBe(1);
      h.ask('m1', story);
      await expect.poll(() => h.answer('m1')).toMatchObject({ notes: [{ topic: make.topic }] });
      h.send(sheet(steps, 'w2'));
      await expect.poll(h.explained).toBe(2);
      expect(h.picks()).toHaveLength(1);
      h.ask('m2', '9+4=');
      await expect.poll(() => h.answer('m2')).toBeDefined();
      h.send(sheet([{ ...NINE, skill: '20以内进位加法' }], 'w3'));
      await expect.poll(h.explained).toBe(3);
      expect(h.picks()).toHaveLength(3);
    } finally { await h.end(); }
  });
});
