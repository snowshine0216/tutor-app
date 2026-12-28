// The list's filters and page, kept in the URL (D34).
import { useRef } from 'react';
import { useSearchParams } from 'react-router';
import { readQuery, setFilter, setPage, type Query } from './query';

export const useListQuery = (keys: readonly string[], pageFilters: Readonly<Record<string, readonly string[]>> = {}) => {
  const [sp, setSp] = useSearchParams();
  const pages = Object.keys(pageFilters);
  const query = readQuery(sp, [...keys, 'page', ...pages]);
  const pending = useRef({ sp, query });
  const update = (edit: (q: Query) => Query) => {
    // Both pagers can correct an out-of-range page before the URL re-renders.
    const next = edit(pending.current.sp === sp ? pending.current.query : query);
    pending.current = { sp, query: next };
    setSp(new URLSearchParams(next as Record<string, string>));
  };
  return {
    query,
    change: (key: string, value: string) => update(q => setFilter(q, key, value, pages.filter(page => pageFilters[page].includes(key)))),
    page: (p: number, key = 'page') => update(q => setPage(q, p, key)),
    clear: () => update(() => ({})),
    replace: (next: Query) => update(() => next),
  };
};
