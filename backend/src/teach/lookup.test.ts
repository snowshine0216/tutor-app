import { describe, expect, it, vi } from 'vitest';
import type { Entry } from '@tutor/shared';
import { lookAgain, LOOK_AGAIN_MS } from './index';

const notes: Entry[] = [
  { id: 1, subject: 'math', topic: '破十法', state: 'learned', note: '十几减几，不够减时先从10里减，再加剩下的数', pitfalls: '忘记加个位的数', grade: '一年级', semester: '上半学期', term: '一年级 上半学期', learnedOn: '2026-12-01', updated: 1 },
  { id: 2, subject: 'math', topic: '认识钟表', state: 'review', note: '分针指向12时是整时', pitfalls: '', grade: '一年级', semester: '上半学期', term: '一年级 上半学期', learnedOn: '2026-12-02', updated: 2 },
];

describe('lookAgain', () => {
  it('FIND: searches with her question or stuck step and caches the result for this talk', { meta: { guards: ['R365.3'] } }, async () => {
    const cache = new Map();
    const searchFn = vi.fn(async (_subject: string, query: string) => (query.includes('破十') || query.includes('10 里减') ? notes[0] : null));
    const first = await lookAgain({ entries: () => notes, search: searchFn, timeoutMs: LOOK_AGAIN_MS }, 'math', '为什么不能先从 10 里减？', cache);
    expect(first?.topic).toBe('破十法');
    expect(searchFn).toHaveBeenCalledTimes(1);
    expect(searchFn).toHaveBeenCalledWith('math', '为什么不能先从 10 里减？');
    // Cached: no second call for the same query.
    const second = await lookAgain({ entries: () => notes, search: searchFn, timeoutMs: LOOK_AGAIN_MS }, 'math', '为什么不能先从 10 里减？', cache);
    expect(second?.topic).toBe('破十法');
    expect(searchFn).toHaveBeenCalledTimes(1);
  });

  it('FIND: failed or slow look-again search resolves to null and never stops the talk', { meta: { guards: ['R365.4'] } }, async () => {
    const cacheErr = new Map();
    const failing = await lookAgain({ entries: () => notes, search: async () => { throw new Error('boom'); }, timeoutMs: 100 }, 'math', '为什么？', cacheErr);
    expect(failing).toBeNull();

    // A search that never returns must time out cleanly at its limit.
    vi.useFakeTimers();
    try {
      const cacheSlow = new Map();
      const never = new Promise<Entry | null>(() => {});
      const pending = lookAgain({ entries: () => notes, search: () => never, timeoutMs: 50 }, 'math', '卡住了', cacheSlow);
      await vi.advanceTimersByTimeAsync(50);
      expect(await pending).toBeNull();
    } finally { vi.useRealTimers(); }
  });

  it('uses keyword search over entries when no custom picker is supplied', async () => {
    const cache = new Map();
    const hit = await lookAgain({ entries: () => notes }, 'math', '破十法怎么从10里减', cache);
    expect(hit?.topic).toBe('破十法');
    const miss = await lookAgain({ entries: () => notes }, 'math', '完全不相干的问题', cache);
    expect(miss).toBeNull();
  });
});
