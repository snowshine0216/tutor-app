import { describe, expect, it } from 'vitest';
import { MAX_HER_TURNS } from '@tutor/shared';
import type { BrainDeps } from '../brain/call';
import type { CompleteRequest } from '../brain/types';
import type { KeyedLesson } from '../brain/reading';
import { CHAT_FAIL_LINE } from './chat';
import { understandSessions } from './session';

const lesson: KeyedLesson = {
  id: '00000000-0000-4000-8000-000000000001',
  subject: 'math',
  questions: [{
    n: 1, label: '1',
    sentence: 'Write a 2-digit number with 3 in the ones place and 5 in the tens place.',
    options: [],
    keywords: [
      { word: '2-digit number', meaning: '两位数' },
      { word: 'digit', meaning: '数字' },
      { word: 'ones place', meaning: '个位' },
      { word: 'tens place', meaning: '十位' },
      { word: 'Write', meaning: '写' },
    ],
    parts: [],
    meaning: '写一个两位数，个位是3，十位是5。',
    prompt: '你想先看哪个词？',
    answer: '53',
    check: { kind: 'none' },
  }],
};

const makeSessions = (replies: Array<string | Error>) => {
  const calls: CompleteRequest[] = [];
  const deps = (): BrainDeps => ({
    provider: {
      id: 'qwen', model: 'qwen3.8-flash',
      complete: async (req) => {
        calls.push(req);
        const next = replies[Math.min(calls.length - 1, replies.length - 1)];
        if (next instanceof Error) throw next;
        return { text: next, usage: { inputTokens: 10, cachedInputTokens: 0, outputTokens: 10 }, latencyMs: 5 };
      },
    },
    effort: 'off', record: () => {}, now: () => new Date(),
  });
  return { sessions: understandSessions(deps), calls };
};

const say = (text: string) => JSON.stringify({ say: text });

describe('understandSessions free chat', () => {
  it('opens without a model call, shows every kept word (>4), and omits the whole meaning (WORDS)', async () => {
    const { sessions, calls } = makeSessions([]);
    const start = await sessions.start({ lesson }, 1);
    expect(calls).toHaveLength(0);
    expect(start.kind).toBe('turn');
    if (start.kind !== 'turn') return;
    expect(start.words).toHaveLength(5);
    expect(start.lines[0]!.text).toContain('Write 写');
    expect(start.lines[0]!.text).toContain('哪里不明白？随便问我。');
    expect(start.lines[0]!.text).not.toContain(lesson.questions[0]!.meaning);
    expect(start.meaning).toBeUndefined();
    expect(start.question).toBe('');
  });

  it('answers each message from the screenshot in sequence with prior chat and nothing added (ANSWER)', { meta: { guards: ['R411.1'] } }, async () => {
    const replies = ['写一个两位数，个位是3，十位是5。', 'digit 就是数字，比如 23 里有 2 和 3 两个数字。', '你好呀！有什么不明白的可以问我。', '因为十位和个位合起来就是一个两位数。'];
    const { sessions, calls } = makeSessions(replies.map(say));
    const start = await sessions.start({ lesson }, 1);
    if (start.kind !== 'turn') throw new Error('expected turn');
    const asked = ['这整句话是什么意思', 'digit 什么意思', '你好', '为什么呀'];
    for (let i = 0; i < asked.length; i++) {
      const turn = await sessions.send({ lesson }, 1, start.session, { type: 'child', text: asked[i]! });
      expect(turn).toMatchObject({ kind: 'turn', question: '', lines: [{ text: replies[i] }] });
      if (i > 0) expect(calls[i]!.prompt).toContain(asked[i - 1]!);
    }
    expect(calls).toHaveLength(4);
  });

  it('gives whole meaning on second 我不懂 and even when the call fails (MEANING)', async () => {
    const { sessions, calls } = makeSessions([say('简单说就是让你写一个数字。'), new Error('offline')]);
    const start = await sessions.start({ lesson }, 1);
    if (start.kind !== 'turn') throw new Error('expected turn');
    const first = await sessions.send({ lesson }, 1, start.session, { type: 'dont_understand' });
    expect(first).toMatchObject({ kind: 'turn' });
    expect(calls[0]!.prompt).toContain('更简单');
    expect((first as { meaning?: string }).meaning).toBeUndefined();
    const second = await sessions.send({ lesson }, 1, start.session, { type: 'child', text: '我还是不懂' });
    expect(second).toMatchObject({ kind: 'turn', meaning: lesson.questions[0]!.meaning, lines: [{ text: lesson.questions[0]!.meaning }] });
    expect((second as { failed?: boolean }).failed).toBeFalsy();
  });

  it('sets failed flag on error and retries the same stored message without duplicating it (FAIL)', async () => {
    const { sessions, calls } = makeSessions([new Error('timeout'), say('digit 就是数字。')]);
    const start = await sessions.start({ lesson }, 1);
    if (start.kind !== 'turn') throw new Error('expected turn');
    const failed = await sessions.send({ lesson }, 1, start.session, { type: 'child', text: 'digit 什么意思' });
    expect(failed.kind).toBe('turn');
    if (failed.kind !== 'turn') return;
    expect(failed.failed).toBe(true);
    expect(failed.lines[0]!.text).toBe(CHAT_FAIL_LINE);

    const retried = await sessions.send({ lesson }, 1, start.session, { type: 'retry' });
    expect(retried.kind).toBe('turn');
    if (retried.kind !== 'turn') return;
    expect(retried.failed).toBeFalsy();
    expect(retried.lines[0]!.text).toBe('digit 就是数字。');
    expect(calls).toHaveLength(2);
    expect(calls[1]!.prompt.match(/digit 什么意思/g)?.length).toBe(1);
  });

  it('gives whole meaning only on the second 我不懂, not on later messages (F1)', async () => {
    const { sessions, calls } = makeSessions([say('简单说。'), say('整题意思。'), say('你好呀！'), say('digit 就是数字。')]);
    const start = await sessions.start({ lesson }, 1);
    if (start.kind !== 'turn') throw new Error('expected turn');
    const ask = (text: string) => sessions.send({ lesson }, 1, start.session, { type: 'child', text });
    const [first, second, third, fourth] = [await ask('我不懂'), await ask('我不懂'), await ask('你好'), await ask('digit 什么意思')];
    const meaning = lesson.questions[0]!.meaning;
    expect((first as { meaning?: string }).meaning).toBeUndefined();
    expect((second as { meaning?: string }).meaning).toBe(meaning);
    expect((third as { meaning?: string }).meaning).toBeUndefined();
    expect((fourth as { meaning?: string }).meaning).toBeUndefined();
    expect((third as { lines: readonly { text: string }[] }).lines[0]!.text).not.toContain(meaning);
    expect((fourth as { lines: readonly { text: string }[] }).lines[0]!.text).not.toContain(meaning);
    expect(calls[2]!.prompt).not.toContain('这次必须完整说出整道题的意思');
    expect(calls[3]!.prompt).not.toContain('这次必须完整说出整道题的意思');
  });

  it('does not raise dontUnderstandCount when naming one word like 我不懂 digit (F4)', async () => {
    const { sessions, calls } = makeSessions([say('digit 就是数字。'), say('简单说就是让你写一个数。')]);
    const start = await sessions.start({ lesson }, 1);
    if (start.kind !== 'turn') throw new Error('expected turn');
    await sessions.send({ lesson }, 1, start.session, { type: 'child', text: '我不懂 digit' });
    const second = await sessions.send({ lesson }, 1, start.session, { type: 'child', text: '我不懂' });
    expect((second as { meaning?: string }).meaning).toBeUndefined();
    expect(calls[1]!.prompt).toContain('更简单');
    expect(calls[1]!.prompt).not.toContain('这次必须完整说出整道题的意思');
  });

  it('keeps the failed message need on retry instead of recomputing from dontUnderstandCount (F1)', async () => {
    const { sessions, calls } = makeSessions([
      say('简单一点说。'),
      say('整题意思给你。'),
      new Error('offline'),
      say('你好呀！'),
    ]);
    const start = await sessions.start({ lesson }, 1);
    if (start.kind !== 'turn') throw new Error('expected turn');
    await sessions.send({ lesson }, 1, start.session, { type: 'dont_understand' });
    await sessions.send({ lesson }, 1, start.session, { type: 'dont_understand' });
    const failed = await sessions.send({ lesson }, 1, start.session, { type: 'child', text: '你好' });
    expect((failed as { failed?: boolean }).failed).toBe(true);
    const retried = await sessions.send({ lesson }, 1, start.session, { type: 'retry' });
    expect((retried as { meaning?: string }).meaning).toBeUndefined();
    expect((retried as { lines: readonly { text: string }[] }).lines[0]!.text).toBe('你好呀！');
    expect(calls[3]!.prompt).not.toContain('这次必须完整说出整道题的意思');
  });

  it('handles silence quietly, repeat without brain call, tap as normal message, and 40-turn limit', async () => {
    const { sessions, calls } = makeSessions([say('好的，我帮你看。')]);
    const start = await sessions.start({ lesson }, 1);
    if (start.kind !== 'turn') throw new Error('expected turn');
    expect(await sessions.send({ lesson }, 1, start.session, { type: 'silence', elapsedMs: 8000 })).toMatchObject({ kind: 'turn', wait: true, lines: [], ended: false });
    expect(await sessions.send({ lesson }, 1, start.session, { type: 'repeat' })).toMatchObject({ kind: 'turn', lines: [{ text: start.lines[0]!.text }] });
    expect(calls).toHaveLength(0);
    expect(await sessions.send({ lesson }, 1, start.session, { type: 'tap', part: '2-digit number' })).toMatchObject({ kind: 'turn', lines: [{ text: '好的，我帮你看。' }] });
    for (let i = 1; i < MAX_HER_TURNS; i++) await sessions.send({ lesson }, 1, start.session, { type: 'child', text: `q${i}` });
    expect(await sessions.send({ lesson }, 1, start.session, { type: 'child', text: 'one more' })).toMatchObject({ kind: 'turn', ended: true });
  });
});
