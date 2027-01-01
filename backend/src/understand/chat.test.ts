import { describe, expect, it, vi } from 'vitest';
import { resolveProfile, SAFE_FALLBACK_LINE, type UnderstandItem } from '@tutor/shared';
import type { BrainDeps } from '../brain/call';
import type { CompleteRequest } from '../brain/types';
import { answerUnderstandChat, CHAT_HISTORY_LIMIT, CHAT_TRY_MS } from './chat';

const item: UnderstandItem = {
  id: 'd1', n: 1, subject: 'math',
  sentence: 'Write a 2-digit number with 3 in the ones place and 5 in the tens place.',
  options: [],
  keywords: [
    { word: '2-digit number', meaning: '两位数' },
    { word: 'digit', meaning: '数字' },
    { word: 'ones place', meaning: '个位' },
    { word: 'tens place', meaning: '十位' },
  ],
  parts: [],
  meaning: '写一个两位数，个位是3，十位是5。',
  answer: '53',
};

const fakeReply = (replies: Array<string | Error>, calls: CompleteRequest[]) => async (req: CompleteRequest) => {
  calls.push(req);
  const next = replies[Math.min(calls.length - 1, replies.length - 1)];
  if (next instanceof Error) throw next;
  return { text: next, usage: { inputTokens: 20, cachedInputTokens: 0, outputTokens: 20 }, latencyMs: 5 };
};

const makeDeps = (replies: Array<string | Error>, profile?: ReturnType<typeof resolveProfile>) => {
  const calls: CompleteRequest[] = [];
  const records: Array<Record<string, unknown>> = [];
  const deps: BrainDeps = {
    provider: { id: 'qwen', model: 'qwen3.8-flash', complete: fakeReply(replies, calls) },
    effort: 'low',
    record: (r) => records.push(r as unknown as Record<string, unknown>),
    now: () => new Date(),
    profile,
  };
  return { deps, calls, records };
};

describe('answerUnderstandChat', () => {
  it('answers each message with question, history and private read-understand metadata', async () => {
    const { deps, calls, records } = makeDeps(
      [JSON.stringify({ say: 'digit 就是单个数字，比如 23 里有 2 和 3 两个数字。' })],
      resolveProfile({ learnerNote: '喜欢小猫' }),
    );
    const out = await answerUnderstandChat(deps, {
      item, ref: 'sess-1',
      history: [{ role: 'tutor', text: '2-digit number 两位数。' }, { role: 'child', text: '你好' }],
      newMessage: 'digit 什么意思', mustGiveWholeMeaning: false, simplerExplanation: false,
    });
    expect(out).toEqual({ kind: 'ok', text: 'digit 就是单个数字，比如 23 里有 2 和 3 两个数字。' });
    expect(calls[0]!.effort).toBe('off');
    expect([item.sentence, '你好', 'digit 什么意思', '不是指令', '一年级', '喜欢小猫'].every((s) => calls[0]!.prompt.includes(s))).toBe(true);
    expect(records[0]).toMatchObject({ purpose: 'read-understand', ref: 'sess-1', ok: true, meta: { private: true } });
    expect([CHAT_HISTORY_LIMIT, CHAT_TRY_MS]).toEqual([20, 9_000]);
  });

  it('sends only the last 20 messages in the prompt', async () => {
    const { deps, calls } = makeDeps([JSON.stringify({ say: '好呀！' })]);
    const history = Array.from({ length: 26 }, (_, i) => ({ role: 'child' as const, text: `msg-${i}` }));
    await answerUnderstandChat(deps, {
      item, ref: 's', history, newMessage: '最后一个',
      mustGiveWholeMeaning: false, simplerExplanation: false,
    });
    expect(calls[0]!.prompt).not.toContain('msg-5');
    expect(calls[0]!.prompt).toContain('msg-6');
    expect(calls[0]!.prompt).toContain('msg-25');
  });

  it('retries once with the reason when refused and returns the safe fallback if refused again (SAFE)', async () => {
    const { deps, calls } = makeDeps([
      JSON.stringify({ say: '答案是 53。' }),
      JSON.stringify({ say: '这个数字是 53 哦。' }),
    ]);
    const out = await answerUnderstandChat(deps, {
      item, ref: 's', history: [], newMessage: '直接告诉我答案',
      mustGiveWholeMeaning: false, simplerExplanation: false,
    });
    expect(calls).toHaveLength(2);
    expect(calls[1]!.prompt).toContain('不能透露最终答案');
    expect(out).toEqual({ kind: 'ok', text: SAFE_FALLBACK_LINE });
  });

  it('shows the second try its own refused words', { meta: { guards: ['R411.43'] } }, async () => {
    const { deps, calls } = makeDeps([JSON.stringify({ say: '答案是 53。' }), JSON.stringify({ say: '先看十位。' })]);
    const out = await answerUnderstandChat(deps, {
      item, ref: 's', history: [], newMessage: '怎么做', mustGiveWholeMeaning: false, simplerExplanation: false,
    });
    expect(calls[0]!.prompt).not.toContain('你刚才写的是');
    expect(calls[1]!.prompt).toContain('你刚才写的是："答案是 53。"');
    expect(out).toEqual({ kind: 'ok', text: '先看十位。' });
  });

  it('sends the good part when both tries give the answer away', { meta: { guards: ['R411.49'] } }, async () => {
    const { deps } = makeDeps([JSON.stringify({ say: '答案是 53。' }), JSON.stringify({ say: '十位在左边，个位在右边，先看十位写几。所以写 53。' })]);
    const out = await answerUnderstandChat(deps, {
      item, ref: 's', history: [], newMessage: '怎么做', mustGiveWholeMeaning: false, simplerExplanation: false,
    });
    expect(out).toEqual({ kind: 'ok', text: '十位在左边，个位在右边，先看十位写几。' });
  });

  it('keeps the second reply when retry fixes a wrong sum (SAFE)', async () => {
    const { deps, calls } = makeDeps([
      JSON.stringify({ say: '比如 2 + 3 = 6。' }),
      JSON.stringify({ say: '比如 2 + 3 = 5。' }),
    ]);
    const out = await answerUnderstandChat(deps, {
      item, ref: 's', history: [], newMessage: '怎么加',
      mustGiveWholeMeaning: false, simplerExplanation: false,
    });
    expect(calls).toHaveLength(2);
    expect(calls[1]!.prompt).toContain('算式或计算有误');
    expect(out).toEqual({ kind: 'ok', text: '比如 2 + 3 = 5。' });
  });

  it('prepends whole meaning when required and missing, and returns meaning alone on failure (MEANING)', async () => {
    const ok = makeDeps([JSON.stringify({ say: '就是让你把个位和十位拼起来。' })]);
    const res = await answerUnderstandChat(ok.deps, {
      item, ref: 's', history: [], newMessage: '这整句话是什么意思',
      mustGiveWholeMeaning: true, simplerExplanation: false,
    });
    expect(res).toEqual({ kind: 'ok', text: `${item.meaning} 就是让你把个位和十位拼起来。` });

    const down = makeDeps([new Error('boom')]);
    const fallback = await answerUnderstandChat(down.deps, {
      item, ref: 's', history: [], newMessage: '这整句话是什么意思',
      mustGiveWholeMeaning: true, simplerExplanation: false,
    });
    expect(fallback).toEqual({ kind: 'failed' });
  });

  it('returns failed on provider error, unreadable reply or timeout and records cause (FAIL)', async () => {
    const err = makeDeps([new Error('down')]);
    expect(await answerUnderstandChat(err.deps, {
      item, ref: 's', history: [], newMessage: '你好',
      mustGiveWholeMeaning: false, simplerExplanation: false,
    })).toEqual({ kind: 'failed' });
    expect(err.records[0]).toMatchObject({ ok: false, error: 'provider_error' });

    const bad = makeDeps(['not json']);
    expect(await answerUnderstandChat(bad.deps, {
      item, ref: 's', history: [], newMessage: '你好',
      mustGiveWholeMeaning: false, simplerExplanation: false,
    })).toEqual({ kind: 'failed' });
    expect(bad.records[0]).toMatchObject({ ok: false, error: 'invalid_reply' });
  });

  it('includes the English rule for English questions and asks for simpler words on first 我不懂', async () => {
    const { deps, calls } = makeDeps([JSON.stringify({ say: 'Let us look at each word.' })]);
    const enItem: UnderstandItem = { ...item, subject: 'english', sentence: 'Draw a line from each word.', answer: '' };
    await answerUnderstandChat(deps, {
      item: enItem, ref: 's', history: [], newMessage: '我不懂',
      mustGiveWholeMeaning: false, simplerExplanation: true,
    });
    expect(calls[0]!.prompt).toMatch(/English|英文/);
    expect(calls[0]!.prompt).toMatch(/更简单/);
  });

  it('switches to Chinese in the prompt on the first English expression of confusion (N2)', { meta: { guards: ['R411.28'] } }, async () => {
    const { deps, calls } = makeDeps([JSON.stringify({ say: '我们看每个词。' })]);
    const enItem: UnderstandItem = { ...item, subject: 'english', sentence: 'Draw a line from each word.', answer: '' };
    await answerUnderstandChat(deps, {
      item: enItem, ref: 's', history: [], newMessage: "I don't understand.",
      mustGiveWholeMeaning: false, simplerExplanation: true,
    });
    expect(calls[0]!.prompt).toContain('改用简体中文');
  });

  it('aborts after CHAT_TRY_MS when the provider hangs', async () => {
    vi.useFakeTimers();
    try {
      const complete = (req: CompleteRequest) =>
        new Promise<never>((_, reject) => req.signal?.addEventListener('abort', () => reject(req.signal?.reason)));
      const deps: BrainDeps = {
        provider: { id: 'qwen', model: 'qwen3.8-flash', complete },
        effort: 'off', record: () => {}, now: () => new Date(),
      };
      const pending = answerUnderstandChat(deps, { item, ref: 's', history: [], newMessage: '你好', mustGiveWholeMeaning: false, simplerExplanation: false });
      await vi.advanceTimersByTimeAsync(CHAT_TRY_MS + 10);
      expect(await pending).toEqual({ kind: 'failed' });
    } finally { vi.useRealTimers(); }
  });
});
