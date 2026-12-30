// Shared custom HTML tab metadata between the top navigation bar and Settings.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { listHtmlTabs, type HtmlTabMeta } from '../api-html-tabs';

type HtmlTabsState = {
  tabs: HtmlTabMeta[];
  loadError: boolean;
  setTabs: (tabs: HtmlTabMeta[]) => void;
};

const HtmlTabsCtx = createContext<HtmlTabsState | null>(null);

const useInitialLoad = (
  mutated: RefObject<boolean>,
  onLoaded: (tabs: HtmlTabMeta[]) => void,
  onError: () => void,
) => {
  useEffect(() => {
    let active = true;
    listHtmlTabs()
      .then((next) => { if (active && !mutated.current) onLoaded(next); })
      .catch(() => { if (active && !mutated.current) onError(); });
    return () => { active = false; };
  }, [mutated, onLoaded, onError]);
};

export const HtmlTabsProvider = ({ children }: { children: ReactNode }) => {
  const [tabs, setTabsState] = useState<HtmlTabMeta[]>([]);
  const [loadError, setLoadError] = useState(false);
  const mutated = useRef(false);
  const applyLoaded = useCallback((next: HtmlTabMeta[]) => { setTabsState(next); setLoadError(false); }, []);
  const setTabs = useCallback((next: HtmlTabMeta[]) => { mutated.current = true; applyLoaded(next); }, [applyLoaded]);
  const markError = useCallback(() => setLoadError(true), []);
  useInitialLoad(mutated, applyLoaded, markError);
  const value = useMemo<HtmlTabsState>(() => ({ tabs, loadError, setTabs }), [tabs, loadError, setTabs]);
  return <HtmlTabsCtx.Provider value={value}>{children}</HtmlTabsCtx.Provider>;
};

export const useHtmlTabs = (): HtmlTabsState => {
  const value = useContext(HtmlTabsCtx);
  if (!value) throw new Error('useHtmlTabs outside HtmlTabsProvider');
  return value;
};
