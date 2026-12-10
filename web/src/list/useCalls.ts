// One paged, filtered model-call list (费用 and 调用记录 share it, D34). A slower older answer never overwrites a newer one.
import { useCallback, useEffect, useState } from 'react';
import { getCalls, getFacets, type Page, type TraceRow } from '../api';
import { callFields, CALL_KEYS } from './fields';
import { useListQuery } from './useListQuery';

const EMPTY: Page<TraceRow> = { rows: [], total: 0, page: 1, size: 20 };

export const useCalls = () => {
  const list = useListQuery(CALL_KEYS);
  const [data, setData] = useState<Page<TraceRow>>(EMPTY);
  const [facets, setFacets] = useState({ models: [] as string[], purposes: [] as string[] });
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const search = new URLSearchParams(list.query as Record<string, string>).toString();

  useEffect(() => { getFacets().then(setFacets).catch(() => undefined); }, []);
  useEffect(() => {
    let current = true;
    getCalls(list.query)
      .then((d) => { if (current) { setData(d); setError(''); } })
      .catch(() => { if (current) setError('读不到调用记录，后端开着吗？'); });
    return () => { current = false; };
  }, [search, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...list, data, error, fields: callFields(facets), reload };
};
