import type { UnderstandReply, UnderstandState } from '@tutor/shared';

const IDLE_MS = 30 * 60_000;

type Session = {
  id: string; n: number; gen: number; state: UnderstandState; latest: UnderstandReply;
  touched: number; timer?: ReturnType<typeof setTimeout>; closeMic?: () => void;
};

const dropOf = (active: Map<string, Session>) => (key: string) => {
  const session = active.get(key);
  clearTimeout(session?.timer);
  session?.closeMic?.();
  active.delete(key);
};

const keepOf = (active: Map<string, Session>, drop: (key: string) => void) => (key: string, session: Session) => {
  clearTimeout(session.timer);
  session.touched = Date.now();
  session.timer = setTimeout(() => drop(key), IDLE_MS).unref();
  active.set(key, session);
};

const getOf = (active: Map<string, Session>, drop: (key: string) => void) => (key: string) => {
  const current = active.get(key);
  if (!current || Date.now() - current.touched < IDLE_MS) return current;
  drop(key);
  return undefined;
};

export const understandStore = () => {
  const active = new Map<string, Session>();
  const drop = dropOf(active);
  return { drop, keep: keepOf(active, drop), get: getOf(active, drop), close: () => [...active.keys()].forEach(drop) };
};

export type UnderstandStore = ReturnType<typeof understandStore>;
