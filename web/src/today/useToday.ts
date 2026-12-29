import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { useKept } from '../keep';
import { attachPageToday } from './midnight';
import { createTodayStore } from './store';

type Store = ReturnType<typeof createTodayStore>;

export const attachTodayListeners = (store: Store) => attachPageToday(store);

export const useToday = () => {
  const [kept, keep] = useKept<Store | null>('today', null);
  const [fallback] = useState(() => kept ?? createTodayStore());
  const store = kept ?? fallback;
  const state = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  useLayoutEffect(() => {
    if (!kept) keep(store);
  }, [keep, kept, store]);
  useLayoutEffect(() => attachTodayListeners(store), [store]);
  return { state, store };
};
