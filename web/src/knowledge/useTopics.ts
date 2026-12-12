import { useEffect, useState } from 'react';
import { getKnowledge } from '../api';
import { toSearch, type Query } from '../list/query';

export const useTopics = (query: Query) => {
  const [page, show] = useState<Awaited<ReturnType<typeof getKnowledge>>>();
  const [failed, fail] = useState(false);
  const [version, bump] = useState(0);
  const search = toSearch(query);
  useEffect(() => {
    let current = true;
    fail(false);
    show(undefined);
    getKnowledge(Object.fromEntries(new URLSearchParams(search))).then(result => {
      if (current) show(result);
    }).catch(() => { if (current) fail(true); });
    return () => { current = false; };
  }, [search, version]);
  return { page, failed, refresh: () => bump(n => n + 1) };
};
