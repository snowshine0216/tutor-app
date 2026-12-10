import { describe, it, expect } from 'vitest';
import { openDb } from '../store/db';
import { cacheKey, makeGradeCache } from './cache';

const base = { image: 'AAA', subject: 'auto', model: 'qwen3.8-flash', effort: 'low', prompt: 'p1' };

describe('cacheKey', () => {
  it('is stable for the same input and changes with photo, subject, model, effort or prompt', () => {
    const k = cacheKey(base);
    expect(cacheKey({ ...base })).toBe(k);
    expect(new Set([
      k, cacheKey({ ...base, image: 'AAB' }), cacheKey({ ...base, subject: 'math' }), cacheKey({ ...base, model: 'deepseek-flash' }),
      cacheKey({ ...base, effort: 'off' }), cacheKey({ ...base, prompt: 'p2' }),
    ]).size).toBe(6);
  });
});

describe('grade cache store', () => {
  it('put/get round-trips, counts hits, reports stats and clears', () => {
    const c = makeGradeCache(openDb(':memory:'));
    expect(c.get('k1')).toBeNull();
    c.put('k1', { subject: 'math', title: 't', skipped: [], items: [] }, { model: 'm', effort: 'low', ts: 1 });
    expect(c.get('k1')).toEqual({ subject: 'math', title: 't', skipped: [], items: [] });
    c.get('k1');
    expect(c.stats()).toMatchObject({ entries: 1, hits: 2 });
    expect(c.clear()).toBe(1);
    expect(c.stats()).toMatchObject({ entries: 0, hits: 0 });
  });
});
