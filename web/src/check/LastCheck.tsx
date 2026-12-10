// Remembers the mistakes of the latest checked sheet so Practice can start from them by default.
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { PracticeRequest } from './view';

type Last = { id: string; req: PracticeRequest };
type Ctx = { last: Last | null; usedId: string | null; remember: (l: Last | null) => void; markUsed: (id: string) => void };

const LastCheckCtx = createContext<Ctx | null>(null);

export const LastCheckProvider = ({ children }: { children: ReactNode }) => {
  const [last, setLast] = useState<Last | null>(null);
  const [usedId, setUsedId] = useState<string | null>(null);
  const remember = useCallback((l: Last | null) => setLast(l), []);
  const markUsed = useCallback((id: string) => setUsedId(id), []);
  const value = useMemo(() => ({ last, usedId, remember, markUsed }), [last, usedId, remember, markUsed]);
  return <LastCheckCtx.Provider value={value}>{children}</LastCheckCtx.Provider>;
};

export const useLastCheck = (): Ctx => {
  const v = useContext(LastCheckCtx);
  if (!v) throw new Error('useLastCheck outside LastCheckProvider');
  return v;
};
