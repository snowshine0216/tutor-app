// The list's filters and page, kept in the URL (D34).
import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { readQuery, setFilter, setPage, type Query } from './query';

export const useListQuery = (keys: readonly string[]) => {
  const [sp, setSp] = useSearchParams();
  const query = readQuery(sp, [...keys, 'page']);
  const apply = useCallback((q: Query) => setSp(new URLSearchParams(q as Record<string, string>)), [setSp]);
  return {
    query,
    change: (key: string, value: string) => apply(setFilter(query, key, value)),
    page: (p: number) => apply(setPage(query, p)),
    clear: () => apply({}),
  };
};
