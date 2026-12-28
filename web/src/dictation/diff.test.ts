import { describe, expect, it } from 'vitest';
import { diffChars } from './diff';

describe('dictation character diff', () => {
  it('marks only changed characters between heard and corrected text', () => {
    const parts = diffChars('我去公圆玩', '我去公园玩');
    expect(parts.filter((p) => p.changed).map((p) => p.text).join('')).toBe('园');
    expect(parts.map((p) => p.text).join('')).toBe('我去公园玩');
  });

  it('handles equal text, insertions and deletions', () => {
    expect(diffChars('你好', '你好')).toEqual([{ text: '你好', changed: false }]);
    const del = diffChars('我我我想吃', '我想吃');
    expect(del.map((p) => p.text).join('')).toBe('我想吃');
    const ins = diffChars('吃苹果', '我想吃苹果');
    expect(ins.filter((p) => p.changed).map((p) => p.text).join('')).toBe('我想');
    expect(ins.map((p) => p.text).join('')).toBe('我想吃苹果');
  });
});
