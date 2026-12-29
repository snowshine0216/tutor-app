import { resolveProfile } from '@tutor/shared';
import { noteLookup } from './note-lookup';
import { OFF } from '../figures/feature';
import { readingNoteItem } from '../voice/tools/reading-method';
import { followupContext } from '../memory/note-prompt';
import { askJudgingLesson } from '../brain/reading';
import { judgingPage } from './reading-judging-fixture';
// T128 (READ, ASK, ONCE, SAFE): photo reading never gets notes; typed follow-ups fetch only their question's notes.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { readLesson, readPrompt } from '../brain/reading';
import type { BrainProvider, CompleteRequest, CompleteResult } from '../brain/types';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { done } from './learning-support';
import { ALL, ASK_ROWS, CHINESE, clock, beVerb, bushi, make, MATH_CN } from './reading-notes-fixtures';

const pickJson = (id: number | null) => JSON.stringify({ items: [{ i: 0, notes: id ? [id] : [] }] });
const isPick = (c: CompleteRequest) => c.prompt.includes('Notes to choose from');

const open = async (practice: BrainProvider | null, gradingReplies: string[]) => {
  const db = openDb(':memory:');
  const grading = fakeProvider(gradingReplies, 'qwen3.8-flash');
  const app = await buildServer({
    db, config: testConfig({ TUTOR_FOLLOWUP_ENABLED: '1' }), pickBrain: () => ({ missing: 'X' }),
    brainFor: (slot) => (slot === 'grading' ? { provider: grading, effort: 'off' } : practice ? { provider: practice, effort: 'low' } : { missing: 'DEEPSEEK_API_KEY' }),
  });
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  const ids = new Map<string, number>();
  for (const k of ALL) ids.set(k.topic, (await post('/api/knowledge', k)).json().id);
  return { db, app, grading, post, ids };
};

const noteTitles = (prompt: string) => {
  const line = prompt.split('\n').find((l) => l.startsWith('{"records"'));
  return line ? (Object.values(JSON.parse(line).records) as string[][]).map((r) => r[1]) : [];
};

const wrongTurn = async (ctx: Awaited<ReturnType<typeof open>>, practice: BrainProvider, pageJson: object, id: string, question: string) => {
  const page = judgingPage(pageJson, id);
  const deps = { db: ctx.db, config: testConfig(), figures: OFF, pickBrain: () => ({ missing: 'test' }),
    brainFor: () => ({ provider: practice, effort: 'off' as const }) };
  const notes = async () => {
    const chosen = await noteLookup(deps, new Map(), id, resolveProfile({}))(readingNoteItem(page.lesson, page.lesson.questions[0]));
    return followupContext(chosen, 1);
  };
  await askJudgingLesson({ provider: ctx.grading, effort: 'off', now: () => new Date(), record() {} }, page, question, notes, 1);
};

const runTurn = async (pageJson: object, question: string, pickTopic: string | null) => {
  const picks: CompleteRequest[] = [];
  const practice: BrainProvider = {
    ...fakeProvider(['']),
    complete: async (req) => {
      picks.push(req);
      return { text: pickJson(pickTopic ? ctx.ids.get(pickTopic)! : null), usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 }, latencyMs: 1 };
    },
  };
  const ctx = await open(practice, [JSON.stringify(pageJson), '{"reply":"先想一想好吗？"}']);
  try {
    const { id } = (await ctx.post('/api/read', { image: 'photo' })).json();
    if (ASK_ROWS.some(([label, page, said]) => label.includes('wrong') && page === pageJson && said === question)) {
      await wrongTurn(ctx, practice, pageJson, id, question);
    } else expect((await ctx.post('/api/read/ask', { id, n: 1, question })).statusCode).toBe(200);
    return { pickCalls: picks.length, titles: noteTitles(ctx.grading.calls[1]?.prompt ?? '') };
  } finally { await done(ctx.app, ctx.db); }
};

const slowPicker = () => {
  let markStarted: () => void = () => {};
  const started = new Promise<void>((resolve) => { markStarted = resolve; });
  const provider: BrainProvider = {
    ...fakeProvider(['']),
    complete: (req) => {
      markStarted();
      return new Promise<CompleteResult>((_, reject) => {
        req.signal?.addEventListener('abort', () => reject(new Error('Request was aborted.')));
      });
    },
  };
  return { provider, started };
};

describe('reading photo and typed follow-up notes', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('READ: /api/read sends no notes and makes no note-pick call', { meta: { guards: ['R330.12'] } }, async () => {
    const practice = fakeProvider([pickJson(1)]);
    const ctx = await open(practice, [JSON.stringify(MATH_CN)]);
    try {
      expect((await ctx.post('/api/read', { image: 'photo', focus: '凑十法' })).statusCode).toBe(200);
      expect(practice.calls).toHaveLength(0);
      for (const k of ALL) expect(ctx.grading.calls[0].prompt).not.toContain(k.note);
    } finally { await done(ctx.app, ctx.db); }
  });

  it('READ: readPrompt and readLesson accept no notes parameter', { meta: { guards: ['R330.13'] } }, async () => {
    expect([readPrompt.length, readLesson.length]).toEqual([1, 3]);
    expect(readPrompt('第 1 题', true)).toContain('"figure"');
  });

  it('ASK: maths, English and 语文 follow-ups fetch notes only when explaining', { meta: { guards: ['R330.14'] } }, async () => {
    for (const [label, page, question, topic, wantCalls, wantTitles] of ASK_ROWS) {
      expect(await runTurn(page, question, topic), label).toEqual({ pickCalls: wantCalls, titles: wantTitles });
    }
  });

  it('ASK: excludes notes of another subject and of another question on the same page', { meta: { guards: ['R330.15'] } }, async () => {
    const practice = fakeProvider([pickJson(1)]);
    const ctx = await open(practice, [JSON.stringify(MATH_CN), '{"reply":"先想一想？"}']);
    try {
      const { id } = (await ctx.post('/api/read', { image: 'photo' })).json();
      practice.calls.length = 0;
      await ctx.post('/api/read/ask', { id, n: 1, question: '怎么做？' });
      const offered = practice.calls[0].prompt;
      const askPrompt = ctx.grading.calls[1].prompt;
      expect(offered).toContain('凑十法');
      expect(offered).not.toContain('am is are');
      expect(offered).not.toContain('木字旁');
      expect(askPrompt).toContain(make.note);
      for (const other of [clock.note, beVerb.note, bushi.note]) expect(askPrompt).not.toContain(other);
    } finally { await done(ctx.app, ctx.db); }
  });

  it('ONCE: typed follow-ups for the same question pick once per lesson and separately across lessons', { meta: { guards: ['R330.16'] } }, async () => {
    const practice = fakeProvider([pickJson(1), pickJson(1)]);
    const ctx = await open(practice, [JSON.stringify(MATH_CN), '{"reply":"再想想？"}', '{"reply":"再想想？"}', JSON.stringify(MATH_CN), '{"reply":"再想想？"}']);
    try {
      const first = (await ctx.post('/api/read', { image: 'photo1' })).json().id;
      await ctx.post('/api/read/ask', { id: first, n: 1, question: '怎么做？' });
      await ctx.post('/api/read/ask', { id: first, n: 1, question: '下一步呢？' });
      const second = (await ctx.post('/api/read', { image: 'photo2' })).json().id;
      await ctx.post('/api/read/ask', { id: second, n: 1, question: '怎么做？' });
      expect(practice.calls).toHaveLength(2);
      expect(ctx.grading.calls.filter(isPick)).toHaveLength(0);
    } finally { await done(ctx.app, ctx.db); }
  });

  it('SAFE: /api/read/ask succeeds with keyword fallback when note-pick takes longer than 4 s', { meta: { guards: ['R330.17'] } }, async () => {
    const { provider, started } = slowPicker();
    const ctx = await open(provider, [JSON.stringify(MATH_CN), '{"reply":"先凑十？"}']);
    try {
      const { id } = (await ctx.post('/api/read', { image: 'photo' })).json();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
      const pending = ctx.post('/api/read/ask', { id, n: 1, question: '怎么做？' });
      await started;
      await vi.advanceTimersByTimeAsync(4_000);
      expect((await pending).statusCode).toBe(200);
      expect(ctx.grading.calls[1].prompt).toContain(make.note);
    } finally { await done(ctx.app, ctx.db); }
  });

  it('SAFE: /api/read/ask succeeds with keyword fallback when note-pick throws', { meta: { guards: ['R330.18'] } }, async () => {
    const broken = fakeProvider([new Error('pick down')]);
    const ctx = await open(broken, [JSON.stringify(CHINESE), '{"reply":"先看偏旁？"}']);
    try {
      const { id } = (await ctx.post('/api/read', { image: 'photo' })).json();
      expect((await ctx.post('/api/read/ask', { id, n: 2, question: '我没懂' })).statusCode).toBe(200);
      expect(noteTitles(ctx.grading.calls[1].prompt)).toEqual(['声调标调']);
    } finally { await done(ctx.app, ctx.db); }
  });

  it('SAFE: /api/read/ask succeeds without notes when the practice key is missing', { meta: { guards: ['R330.19'] } }, async () => {
    const ctx = await open(null, [JSON.stringify(MATH_CN), '{"reply":"先数一数？"}']);
    try {
      const { id } = (await ctx.post('/api/read', { image: 'photo' })).json();
      expect((await ctx.post('/api/read/ask', { id, n: 1, question: '怎么做？' })).statusCode).toBe(200);
      expect(noteTitles(ctx.grading.calls[1].prompt)).toEqual([]);
    } finally { await done(ctx.app, ctx.db); }
  });
});
