import { localDay } from './days';

const MIDNIGHT_CHECK_MS = 30_000;
const TYPING_PAUSE_MS = 60_000;

export const canAutoAdvanceDay = (now: number, lastInputAt: number | undefined): boolean =>
  lastInputAt === undefined || now < lastInputAt || now - lastInputAt >= TYPING_PAUSE_MS;

type MidnightStore = {
  show: (today: string) => void;
  suspend: () => void;
  leave: () => void;
  snapshot: () => { today: string };
};

const typing = { count: 0, lastAt: undefined as number | undefined };
const markInput = () => { typing.lastAt = Date.now(); };

const bindTypingEvents = () => {
  if (typing.count === 0) {
    typing.lastAt = undefined;
    document.addEventListener('input', markInput);
    document.addEventListener('compositionupdate', markInput);
  }
  typing.count += 1;
  return () => {
    typing.count -= 1;
    if (typing.count !== 0) return;
    typing.lastAt = undefined;
    document.removeEventListener('input', markInput);
    document.removeEventListener('compositionupdate', markInput);
  };
};

const bindPageEvents = (store: MidnightStore, show: () => void, check: () => void) => {
  const visibility = () => (document.visibilityState === 'hidden' ? store.suspend() : show());
  const unbindTyping = bindTypingEvents();
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pageshow', show);
  window.addEventListener('pagehide', store.suspend);
  window.addEventListener('focus', check);
  return () => {
    unbindTyping();
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('pageshow', show);
    window.removeEventListener('pagehide', store.suspend);
    window.removeEventListener('focus', check);
  };
};

export const attachPageToday = (store: MidnightStore) => {
  const show = () => { if (document.visibilityState === 'visible') store.show(localDay(new Date())); };
  const check = () => {
    const today = localDay(new Date());
    if (document.visibilityState !== 'visible' || today === store.snapshot().today) return;
    if (canAutoAdvanceDay(Date.now(), typing.lastAt)) store.show(today);
  };
  show();
  const unbind = bindPageEvents(store, show, check);
  const timer = setInterval(check, MIDNIGHT_CHECK_MS);
  return () => { store.leave(); clearInterval(timer); unbind(); };
};
