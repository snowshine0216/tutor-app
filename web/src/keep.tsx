// Page state that survives switching tabs: like useState, but stored above the routes by key.
// Async work (a grade in flight) can finish into it even after the page unmounts.
import { createContext, useCallback, useContext, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';

export type Store = Readonly<Record<string, unknown>>;

export const keptValue = <T,>(all: Store, key: string, initial: T): T =>
  (key in all ? all[key] : initial) as T;

export const keepUpdate = <T,>(all: Store, key: string, update: SetStateAction<T>, initial: T): Store => {
  const prev = keptValue(all, key, initial);
  const value = typeof update === 'function' ? (update as (p: T) => T)(prev) : update;
  return { ...all, [key]: value };
};

type Ctx = { all: Store; set: <T>(key: string, update: SetStateAction<T>, initial: T) => void };
const KeepCtx = createContext<Ctx | null>(null);

export const KeepProvider = ({ children }: { children: ReactNode }) => {
  const [all, setAll] = useState<Store>({});
  const set = useCallback(<T,>(key: string, update: SetStateAction<T>, initial: T) =>
    setAll((a) => keepUpdate(a, key, update, initial)), []);
  const value = useMemo(() => ({ all, set }), [all, set]);
  return <KeepCtx.Provider value={value}>{children}</KeepCtx.Provider>;
};

export const useKept = <T,>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] => {
  const ctx = useContext(KeepCtx);
  if (!ctx) throw new Error('useKept outside KeepProvider');
  const { all, set } = ctx;
  // `initial` is only used when the key is missing; a stable setter keeps effects quiet.
  const setter = useCallback((u: SetStateAction<T>) => set(key, u, initial), [key, set]); // eslint-disable-line react-hooks/exhaustive-deps
  return [keptValue(all, key, initial), setter];
};
