import { describe, expect, it } from 'vitest';
import type { BrainDeps } from '../brain/call';
import type { CompleteRequest } from '../brain/types';
import type { KeyedLesson } from '../brain/reading';
import { understandSessions } from './session';

const lesson: KeyedLesson = {
  id: '00000000-0000-4000-8000-000000000001',
  subject: 'math',
  questions: [{
    n: 1, label: '1', sentence: 'There are 13 birds. 5 fly away. How many are left?',
    options: [], keywords: [{ word: 'fly away', meaning: '飞走' }, { word: 'left', meaning: '剩下' }],
    parts: [{ id: 'all', text: '有 13 只鸟，飞走了 5 只，还剩几只？' }],
    meaning: '有 13 只鸟，飞走了 5 只，还剩几只？', prompt: '你想先看哪个词？', answer: '8', check: { kind: 'none' },
  }],
};

const say = (text: string) => JSON.stringify({ say: text });

const brainWith = (texts: (string | Error | Promise<string>)[]) => {
  const calls: CompleteRequest[] = [];
  const deps = (): BrainDeps => ({
    provider: {
      id: 'qwen', model: 'qwen3.8-flash',
      complete: async (req) => {
        calls.push(req);
        const next = texts[calls.length - 1];
        if (next instanceof Error) throw next;
        const text = next instanceof Promise ? await next : (next ?? say('好的。'));
        return { text, usage: { inputTokens: 10, cachedInputTokens: 0, outputTokens: 10 }, latencyMs: 5 };
      },
    },
    effort: 'off', record: () => {}, now: () => new Date(),
  });
  return { deps, calls };
};

const makeSessions = (texts: Parameters<typeof brainWith>[0]) => {
  const { deps, calls } = brainWith(texts);
  return { sessions: understandSessions(deps), calls };
};

const startOne = async (sessions: ReturnType<typeof understandSessions>) => {
  const start = await sessions.start({ lesson }, 1);
  if (start.kind !== 'turn') throw new Error('expected turn');
  return start.session;
};

describe('understand session message id idempotency and retry (Step 2)', () => {
  it('returns the same reply without another model call or extra confusion count for a duplicate id (B8)', { meta: { guards: ['R411.14'] } }, async () => {
    const { sessions, calls } = makeSessions([say('我先换个简单说法。'), say('第二次应该出整句意思。')]);
    const sid = await startOne(sessions);
    const id = '11111111-1111-4111-8111-111111111111';

    const r1 = await sessions.send({ lesson }, 1, sid, { type: 'dont_understand', id });
    const r2 = await sessions.send({ lesson }, 1, sid, { type: 'dont_understand', id });

    expect(calls).toHaveLength(1);
    expect(r1).toEqual(r2);
    expect(r2.kind === 'turn' && r2.lines[0]?.text).toBe('我先换个简单说法。');
    expect(r2.kind === 'turn' && r2.meaning).toBeUndefined();
    sessions.close();
  });

  it('re-asks the model with the same needs when retrying the same id after a failure', { meta: { guards: ['R411.15'] } }, async () => {
    const { sessions, calls } = makeSessions([new Error('boom'), say('再试试，我换个简单说法。')]);
    const sid = await startOne(sessions);
    const id = '22222222-2222-4222-8222-222222222222';

    const failed = await sessions.send({ lesson }, 1, sid, { type: 'dont_understand', id });
    expect(failed.kind === 'turn' && failed.failed).toBe(true);

    const retried = await sessions.send({ lesson }, 1, sid, { type: 'dont_understand', id });
    expect(calls).toHaveLength(2);
    expect(retried.kind === 'turn' && !retried.failed).toBe(true);
    expect(retried.kind === 'turn' && retried.lines[0]?.text).toBe('再试试，我换个简单说法。');
    expect(retried.kind === 'turn' && retried.meaning).toBeUndefined();
    expect(calls[1]!.prompt).not.toContain('我不懂\n');
    expect(calls[1]!.prompt).toContain('更简单');
    sessions.close();
  });

  it('waits for the same in-flight result when a duplicate id arrives while running', { meta: { guards: ['R411.16'] } }, async () => {
    let resolveModel!: (v: string) => void;
    const inflight = new Promise<string>((r) => { resolveModel = r; });
    const { sessions, calls } = makeSessions([inflight]);
    const sid = await startOne(sessions);
    const id = '33333333-3333-4333-8333-333333333333';

    const p1 = sessions.send({ lesson }, 1, sid, { type: 'child', text: 'fly 是什么意思', id });
    const p2 = sessions.send({ lesson }, 1, sid, { type: 'child', text: 'fly 是什么意思', id });
    await Promise.resolve();
    resolveModel(say('fly 是飞。'));
    const [r1, r2] = await Promise.all([p1, p2]);

    expect(calls).toHaveLength(1);
    expect(r1).toEqual(r2);
    expect(r1.kind === 'turn' && r1.lines[0]?.text).toBe('fly 是飞。');
    sessions.close();
  });

  it('asks again with the same id after the first try threw, and does not count it twice', { meta: { guards: ['R411.29'] } }, async () => {
    const { deps, calls } = brainWith([say('我先换个简单说法。')]);
    const missingKey = () => { throw new Error('DASHSCOPE_API_KEY is missing'); };
    const brains = [missingKey, deps];
    const sessions = understandSessions(() => (brains.shift() ?? deps)());
    const sid = await startOne(sessions);
    const id = '44444444-4444-4444-8444-444444444444';

    await expect(sessions.send({ lesson }, 1, sid, { type: 'dont_understand', id })).rejects.toThrow('DASHSCOPE_API_KEY');
    const retried = await sessions.send({ lesson }, 1, sid, { type: 'dont_understand', id });

    expect(calls).toHaveLength(1);
    expect(retried.kind === 'turn' && retried.lines[0]?.text).toBe('我先换个简单说法。');
    expect(retried.kind === 'turn' && retried.meaning).toBeUndefined();
    sessions.close();
  });

  it('counts one 我不懂 once when a failed reply is followed by an error and then works', { meta: { guards: ['R411.37'] } }, async () => {
    const { deps, calls } = brainWith([new Error('boom'), say('我先换个简单说法。')]);
    const missingKey = () => { throw new Error('DASHSCOPE_API_KEY is missing'); };
    const brains = [deps, missingKey, deps];
    const sessions = understandSessions(() => (brains.shift() ?? deps)());
    const sid = await startOne(sessions);
    const event = { type: 'dont_understand' as const, id: '55555555-5555-4555-8555-555555555555' };
    await sessions.send({ lesson }, 1, sid, event);
    await expect(sessions.send({ lesson }, 1, sid, event)).rejects.toThrow('DASHSCOPE_API_KEY');
    const reply = await sessions.send({ lesson }, 1, sid, event);
    expect([calls.length, reply.kind === 'turn' && reply.meaning]).toEqual([2, undefined]);
    sessions.close();
  });

  it('keeps old events without id and legacy retry working', async () => {
    const { sessions, calls } = makeSessions([new Error('boom'), say('旧版重试成功。')]);
    const sid = await startOne(sessions);

    const r1 = await sessions.send({ lesson }, 1, sid, { type: 'child', text: 'fly 什么意思' });
    expect(r1.kind === 'turn' && r1.failed).toBe(true);
    const r2 = await sessions.send({ lesson }, 1, sid, { type: 'retry' });
    expect(calls).toHaveLength(2);
    expect(r2.kind === 'turn' && r2.lines[0]?.text).toBe('旧版重试成功。');
    sessions.close();
  });
});
