import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { useKept } from '../keep';
import { localDay } from './days';
import { createTodayStore } from './store';

type Store = ReturnType<typeof createTodayStore>;

export const attachTodayListeners = (store: Store) => {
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
