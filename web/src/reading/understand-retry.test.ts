import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CheckTalkReply, UnderstandTalkEvent, UnderstandTurn } from '@tutor/shared';
import type { BrainDeps } from '../../../backend/src/brain/call';
import type { CompleteRequest } from '../../../backend/src/brain/types';
import type { KeyedLesson } from '../../../backend/src/brain/reading';
import { understandSessions } from '../../../backend/src/understand/session';
import { createTalkController, type TalkView } from '../check/talk-controller';

const lesson: KeyedLesson = {
  id: '00000000-0000-4000-8000-000000000002', subject: 'math',
  questions: [{
    n: 1, label: '1', sentence: 'There are 13 birds. 5 fly away. How many are left?', options: [],
    keywords: [{ word: 'fly away', meaning: '飞走' }, { word: 'left', meaning: '剩下' }],
    parts: [{ id: 'all', text: '有 13 只鸟，飞走了 5 只，还剩几只？' }],
    meaning: '有 13 只鸟，飞走了 5 只，还剩几只？', prompt: '你想先看哪个词？', answer: '8', check: { kind: 'none' },
  }],
};

const say = (text: string) => JSON.stringify({ say: text });
const idOf = (e: UnderstandTalkEvent) => (e as { id?: string }).id;
const flush = () => new Promise((r) => setTimeout(r, 15));
type Intercept = (e: UnderstandTalkEvent, s: string | undefined, real: () => Promise<CheckTalkReply>) => Promise<CheckTalkReply>;
type Ctrl = ReturnType<typeof createTalkController<UnderstandTalkEvent>> & { retry?: (renew?: () => undefined) => void };

beforeEach(() => { vi.stubGlobal('document', { hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }); });
afterEach(() => { vi.unstubAllGlobals(); });

const makeBrain = (replies: (string | Error)[], calls: CompleteRequest[]) => (): BrainDeps => ({
  provider: {
    id: 'qwen', model: 'qwen3.8-flash',
    complete: async (req) => {
      calls.push(req);
      const next = replies[calls.length - 1];
      if (next instanceof Error) throw next;
      return { text: say(next ?? '好的。'), usage: { inputTokens: 10, cachedInputTokens: 0, outputTokens: 10 }, latencyMs: 5 };
    },
  },
  effort: 'off', record: () => {}, now: () => new Date(),
});

const makeRuntime = (update: (patch: Partial<TalkView>) => void) => ({
  say: (_text: string, opts?: { onSettled?: () => void }) => opts?.onSettled?.(),
  stopSpeech: vi.fn(), answer: vi.fn(), written: vi.fn(), pushToTalk: true, update,
});

const makeHarness = (brainReplies: (string | Error)[], intercept?: Intercept) => {
  const calls: CompleteRequest[] = [];
  const sessions = understandSessions(makeBrain(brainReplies, calls));
  const sent: { event: UnderstandTalkEvent; session?: string }[] = [];
  let view: TalkView = { busy: false, retry: false, message: '', messages: [] };
  const start = vi.fn(async () => await sessions.start({ lesson }, 1) as CheckTalkReply);
  const send = vi.fn(async (event: UnderstandTalkEvent, session?: string) => {
    sent.push({ event, session });
    const real = async () => await sessions.send({ lesson }, 1, session, event) as CheckTalkReply;
    return intercept ? intercept(event, session, real) : real();
  });
  const ports = { start, send, leave: vi.fn(), bind: vi.fn(), openMic: () => ({ close: vi.fn(), connect: vi.fn() } as never), preparing: '准备中…', startWaitMs: 5000, messageIds: true };
  const controller = createTalkController<UnderstandTalkEvent>(ports, makeRuntime((p) => { view = { ...view, ...p }; })) as Ctrl;
  return { controller, getView: () => view, start, sent, calls, close: () => sessions.close() };
};

const abortOnceOn = (pred: (e: UnderstandTalkEvent) => boolean, msg: string): Intercept => {
  let done = false;
  return async (e, _s, real) => (!done && pred(e) ? (done = true, Promise.reject(new Error(msg))) : real());
};

const dropResponseOnce = (pred: (e: UnderstandTalkEvent) => boolean): Intercept => {
  let done = false;
  return async (e, _s, real) => { const r = await real(); if (!done && pred(e)) { done = true; throw new Error('lost'); } return r; };
};

const expireOnceOnChild = (): Intercept => {
  let done = false;
  return async (e, _s, real) => (e.type === 'child' && !done ? (done = true, { kind: 'expired', message: '过期' }) : real());
};

describe('understand retry with real controller and real session (Step 2)', () => {
  it('never resends a previous successful question when silence fails (B6)', { meta: { guards: ['R411.17'] } }, async () => {
    const h = makeHarness(['left 在这里就是剩下的意思。'], abortOnceOn((e) => e.type === 'silence', 'network'));
    h.controller.start(); await flush();
    h.controller.send({ type: 'child', text: 'left 什么意思' }); await flush();
    const before = h.getView().messages.length;
    h.controller.send({ type: 'silence', elapsedMs: 8000 }); await flush();
    expect([h.getView().retry, h.getView().messages.length, h.sent.filter((s) => s.event.type === 'child').length]).toEqual([false, before, 1]);
    h.close();
  });

  it('retries the new failed message instead of an older provider-failed message (B7)', { meta: { guards: ['R411.18'] } }, async () => {
    const h = makeHarness([new Error('bad json'), 'left 是剩下的意思。'], abortOnceOn((e) => e.type === 'child' && e.text === 'left 什么意思', 'network'));
    h.controller.start(); await flush();
    h.controller.send({ type: 'child', text: 'fly 什么意思' }); await flush();
    expect((h.getView().turn as UnderstandTurn | undefined)?.failed).toBe(true);
    h.controller.send({ type: 'child', text: 'left 什么意思' }); await flush();
    const renew = vi.fn();
    h.controller.retry?.(renew); await flush();
    const kids = h.sent.filter((s) => s.event.type === 'child');
    expect([kids.length, idOf(kids[2]!.event), renew.mock.calls.length, h.sent.some((s) => s.event.type === 'retry')]).toEqual([3, idOf(kids[1]!.event), 0, false]);
    expect(h.getView().messages.some((m) => m.text === 'left 是剩下的意思。')).toBe(true);
    h.close();
  });

  it('returns the same reply and counts 我不懂 once when response is lost after processing (B8)', { meta: { guards: ['R411.19'] } }, async () => {
    const h = makeHarness(['我听到啦，先换个简单说法。', '整句意思是13只鸟。'], dropResponseOnce((e) => e.type === 'dont_understand'));
    h.controller.start(); await flush();
    h.controller.send({ type: 'dont_understand' }); await flush();
    expect(h.getView().retry).toBe(true);
    h.controller.retry?.(); await flush();
    expect([h.calls.length, idOf(h.sent[1]!.event)]).toEqual([1, idOf(h.sent[0]!.event)]);
    expect(h.getView().messages.some((m) => m.text === '我听到啦，先换个简单说法。')).toBe(true);
    expect(h.getView().messages.some((m) => m.text.includes('有 13 只鸟'))).toBe(false);
    h.close();
  });

  it('re-asks the real session on provider failure via retry() with the same id (N4 survivor)', { meta: { guards: ['R411.20'] } }, async () => {
    const h = makeHarness([new Error('timeout'), 'fly 是飞的意思。']);
    h.controller.start(); await flush();
    h.controller.send({ type: 'child', text: 'fly 什么意思' }); await flush();
    expect((h.getView().turn as UnderstandTurn | undefined)?.failed).toBe(true);
    const renew = vi.fn();
    h.controller.retry?.(renew); await flush();
    expect([renew.mock.calls.length, h.sent.some((s) => s.event.type === 'retry'), idOf(h.sent[1]!.event)]).toEqual([0, false, idOf(h.sent[0]!.event)]);
    expect(h.getView().messages.some((m) => m.text === 'fly 是飞的意思。')).toBe(true);
    h.close();
  });

  it('renews talkMic and restarts when start failed, and re-sends once if session expired', async () => {
    const h = makeHarness(['fly 是飞。']);
    h.start.mockRejectedValueOnce(new Error('offline'));
    h.controller.start(); await flush();
    const renew = vi.fn();
    h.controller.retry?.(renew); await flush();
    expect([renew.mock.calls.length, h.start.mock.calls.length]).toEqual([1, 2]);
    const h2 = makeHarness(['fly 是飞。'], expireOnceOnChild());
    h2.controller.start(); await flush();
    h2.controller.send({ type: 'child', text: 'fly 什么意思' }); await flush(); await flush();
    const kids = h2.sent.filter((s) => s.event.type === 'child');
    expect([h2.start.mock.calls.length, kids.length, idOf(kids[1]!.event)]).toEqual([2, 2, idOf(kids[0]!.event)]);
    h.close(); h2.close();
  });

  it('never treats a failed repeat or stop as her last message', async () => {
    const h = makeHarness(['left 是剩下。'], async (e, _s, real) => (e.type === 'repeat' || e.type === 'stop' ? Promise.reject(new Error('network')) : real()));
    h.controller.start(); await flush();
    h.controller.send({ type: 'child', text: 'left 什么意思' }); await flush();
    h.controller.send({ type: 'repeat' }); await flush();
    h.controller.retry?.(); await flush();
    h.controller.send({ type: 'stop' }); await flush();
    h.controller.retry?.(); await flush();
    expect(h.sent.filter((s) => s.event.type === 'child')).toHaveLength(1);
    h.close();
  });

  it('still offers 再试一次 for a lost message after 再说一遍', { meta: { guards: ['R411.36'] } }, async () => {
    const h = makeHarness(['fly 是飞的意思。'], abortOnceOn((e) => e.type === 'child', 'network'));
    h.controller.start(); await flush();
    h.controller.send({ type: 'child', text: 'fly 什么意思' }); await flush();
    h.controller.send({ type: 'repeat' }); await flush();
    expect([h.getView().retry, h.calls.length]).toEqual([true, 0]);
    h.controller.retry?.(); await flush();
    expect([h.getView().retry, h.getView().messages.some((m) => m.text === 'fly 是飞的意思。')]).toEqual([false, true]);
    h.close();
  });
});
