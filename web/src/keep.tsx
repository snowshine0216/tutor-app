// Page state that survives switching tabs: like useState, but stored above the routes by key.
// Async work (a grade in flight) can finish into it even after the page unmounts.
import { createContext, useCallback, useContext, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';

export type Store = Readonly<Record<string, unknown>>;

export const keptValue = <T,>(all: Store, key: string, initial: T): T =>
  (key in all ? all[key] : initial) as T;

export const keepUpdate = <T,>(all: Store, key: string, update: SetStateAction<T>, initial: T): Store => {
  const prev = keptValue(all, key, initial);
  const value = typeof update === 'function' ? (update as (p: T) => T)(prev) : update;
  return { ...all, [key]: value };
};

type Ctx = {
  all: Store;
  set: <T>(key: string, update: SetStateAction<T>, initial: T) => void;
  read: () => Store;
  update: (fn: (all: Store) => Store) => void;
};
const KeepCtx = createContext<Ctx | null>(null);

export const KeepProvider = ({ children }: { children: ReactNode }) => {
  const [all, setAll] = useState<Store>({});
  const ref = useRef<Store>(all);
  const update = useCallback((fn: (prev: Store) => Store) => {
    const next = fn(ref.current);
    if (next === ref.current) return;
    ref.current = next;
    setAll(next);
  }, []);
  const read = useCallback(() => ref.current, []);
  const set = useCallback(<T,>(key: string, u: SetStateAction<T>, initial: T) =>
    update((a) => keepUpdate(a, key, u, initial)), [update]);
  const value = useMemo(() => ({ all, set, read, update }), [all, set, read, update]);
  return <KeepCtx.Provider value={value}>{children}</KeepCtx.Provider>;
};

export const useKeepStore = () => {
  const ctx = useContext(KeepCtx);
  if (!ctx) throw new Error('useKeepStore outside KeepProvider');
  return ctx;
};

export const useOptionalKeepStore = () => useContext(KeepCtx);

export const useOptionalKept = <T,>(key: string, initial: T): T => {
  const ctx = useContext(KeepCtx);
  return ctx ? keptValue(ctx.all, key, initial) : initial;
};

export const useKept = <T,>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] => {
  const ctx = useContext(KeepCtx);
  if (!ctx) throw new Error('useKept outside KeepProvider');
  const { all, set } = ctx;
  // `initial` is only used when the key is missing; a stable setter keeps effects quiet.
  const setter = useCallback((u: SetStateAction<T>) => set(key, u, initial), [key, set]); // eslint-disable-line react-hooks/exhaustive-deps
  return [keptValue(all, key, initial), setter];
};

export const useKeptOrLocal = <T,>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] => {
  const ctx = useContext(KeepCtx);
  const [local, setLocal] = useState<T>(initial);
  const keptSet = useCallback((u: SetStateAction<T>) => ctx?.set(key, u, initial), [key, ctx]); // eslint-disable-line react-hooks/exhaustive-deps
  return ctx ? [keptValue(ctx.all, key, initial), keptSet] : [local, setLocal];
};
