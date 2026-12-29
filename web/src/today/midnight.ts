import { localDay } from './days';

const MIDNIGHT_CHECK_MS = 30_000;

type MidnightStore = {
  show: (today: string) => void;
  suspend: () => void;
  leave: () => void;
  snapshot: () => { today: string };
};

const bindPageEvents = (store: MidnightStore, show: () => void, check: () => void) => {
  const visibility = () => (document.visibilityState === 'hidden' ? store.suspend() : show());
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pageshow', show);
  window.addEventListener('pagehide', store.suspend);
  window.addEventListener('focus', check);
  return () => {
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('pageshow', show);
    window.removeEventListener('pagehide', store.suspend);
    window.removeEventListener('focus', check);
  };
};

export const attachPageToday = (store: MidnightStore) => {
  const show = () => { if (document.visibilityState === 'visible') store.show(localDay(new Date())); };
  const check = () => {
    const now = localDay(new Date());
    if (document.visibilityState === 'visible' && now !== store.snapshot().today) store.show(now);
  };
  show();
  const unbind = bindPageEvents(store, show, check);
  const timer = setInterval(check, MIDNIGHT_CHECK_MS);
  return () => { store.leave(); clearInterval(timer); unbind(); };
};
