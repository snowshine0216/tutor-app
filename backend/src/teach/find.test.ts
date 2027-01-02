import { describe, expect, it, vi } from 'vitest';
import type { Entry } from '@tutor/shared';
import { findNoteForItem } from './find';

const notes: Entry[] = [
  { id: 1, subject: 'math', topic: '破十法', state: 'learned', note: '十几减几不够减时先从10里减', pitfalls: '', grade: '一年级', semester: '上半学期', term: '一年级 上半学期', learnedOn: '2026-12-01', updated: 1 },
  { id: 2, subject: 'math', topic: '认识钟表', state: 'learned', note: '分针指向12是整时', pitfalls: '', grade: '一年级', semester: '上半学期', term: '一年级 上半学期', learnedOn: '2026-12-02', updated: 2 },
];

const checkFallbacks = async () => {
  const kw = await findNoteForItem({ entries: () => notes, pick: async () => undefined }, 'math', { question: '破十法怎么算13减8' });
  expect([kw.via, kw.note?.id]).toEqual(['search', 1]);
  const boom = await findNoteForItem({ entries: () => { throw new Error('db error'); }, pick: async () => [[1]] }, 'math', { question: '13 - 8 = □' });
  expect(boom).toEqual({ via: 'none', note: null });
  const never = await findNoteForItem({ entries: () => notes, pick: () => new Promise(() => {}), timeoutMs: 40 }, 'math', { question: '13 - 8 = □' });
  expect(never).toEqual({ via: 'none', note: null });
};

describe('findNoteForItem', () => {
  it('FIND: reuses chooseForItems (linked, picked, keyword fallback, none) and returns null on error or timeout', { meta: { guards: ['R365.46'] } }, async () => {
    const noCallPick = vi.fn(async () => undefined);
    const linked = await findNoteForItem({ entries: () => notes, pick: noCallPick }, 'math', { question: '13 - 8 = □', knowledgeId: 1 });
    expect([linked.via, linked.note?.id]).toEqual(['link', 1]);
    expect(noCallPick).not.toHaveBeenCalled();
    const picked = await findNoteForItem({ entries: () => notes, pick: async () => [[1]] }, 'math', { question: '13 - 8 = □' });
    expect([picked.via, picked.note?.id]).toEqual(['pick', 1]);
    const none = await findNoteForItem({ entries: () => notes, pick: async () => [[]] }, 'math', { question: '13 - 8 = □' });
    expect(none).toEqual({ via: 'none', note: null });
    await checkFallbacks();
  });
});
