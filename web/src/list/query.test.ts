import { describe, it, expect } from 'vitest';
import { pageCount, pageOf, readQuery, setFilter, setPage, toSearch } from './query';

describe('list query in the URL (D34)', () => {
  const sp = new URLSearchParams('model=qwen&page=3&junk=1&purpose=');
  it('reads only the known, non-empty keys', () => expect(readQuery(sp, ['model', 'purpose', 'page'])).toEqual({ model: 'qwen', page: '3' }));
  it('changing a filter goes back to page 1; an empty value removes the filter', () => {
    expect(setFilter({ model: 'qwen', page: '3' }, 'purpose', 'grade')).toEqual({ model: 'qwen', purpose: 'grade' });
    expect(setFilter({ model: 'qwen', page: '3' }, 'model', '')).toEqual({});
  });
  it('page 1 is the default and is not written', () => {
    expect(setPage({ model: 'q' }, 1)).toEqual({ model: 'q' });
    expect(setPage({ model: 'q' }, 2)).toEqual({ model: 'q', page: '2' });
    expect(pageOf({})).toBe(1);
    expect(pageOf({ page: 'x' })).toBe(1);
    expect(pageOf({ page: '4' })).toBe(4);
  });
  it('page count is at least 1', () => {
    expect(pageCount(0, 20)).toBe(1);
    expect(pageCount(41, 20)).toBe(3);
  });
  it('serialises to a search string', () => expect(toSearch({ a: '1', b: 'x y' })).toBe('a=1&b=x+y'));
});
