import type { UnderstandReply, UnderstandState, UnderstandTurn } from '@tutor/shared';

const IDLE_MS = 30 * 60_000;

type LastMessage = {
  id: string;
  promise?: Promise<UnderstandReply>;
  turn?: UnderstandTurn;
  failed?: boolean;
};

type Session = {
  id: string; n: number; gen: number; state: UnderstandState; latest: UnderstandReply;
  lastMsg?: LastMessage;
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

// After an error, 再试一次 asks again instead of getting the same error back.
const forgetMsgOf = (active: Map<string, Session>) => (key: string, msgId: string, before?: LastMessage) => (error: unknown): never => {
  const live = active.get(key);
  if (live?.lastMsg?.id === msgId) live.lastMsg = before;
  throw error;
};

export const understandStore = () => {
  const active = new Map<string, Session>();
  const drop = dropOf(active);
  return { drop, forgetMsg: forgetMsgOf(active), keep: keepOf(active, drop), get: getOf(active, drop), close: () => [...active.keys()].forEach(drop) };
};

export type UnderstandStore = ReturnType<typeof understandStore>;
