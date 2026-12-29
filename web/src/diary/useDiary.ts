import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { useKept } from '../keep';
import { attachPageToday } from '../today/midnight';
import { createDiaryStore } from './store';

type Store = ReturnType<typeof createDiaryStore>;

export const attachDiaryListeners = (store: Store) => attachPageToday(store);

export const useDiary = () => {
  const [kept, keep] = useKept<Store | null>('today-diary', null);
  const [fallback] = useState(() => kept ?? createDiaryStore());
  const store = kept ?? fallback;
  const state = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  useLayoutEffect(() => {
    if (!kept) keep(store);
  }, [keep, kept, store]);
  useLayoutEffect(() => attachDiaryListeners(store), [store]);
  return { state, store };
};
