import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { useKept } from '../keep';
import { localDay } from '../today/days';
import { createDiaryStore } from './store';

type Store = ReturnType<typeof createDiaryStore>;

export const attachDiaryListeners = (store: Store) => {
  const show = () => { if (document.visibilityState === 'visible') store.show(localDay(new Date())); };
  const visibility = () => { if (document.visibilityState === 'hidden') store.suspend(); else show(); };
  show();
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pageshow', show);
  window.addEventListener('pagehide', store.suspend);
  return () => {
    store.leave();
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('pageshow', show);
    window.removeEventListener('pagehide', store.suspend);
  };
};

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
