// FIGURES_ENABLED (T108), page side. The backend reads the flag once and tells the page through /api/settings
// (features.figures). Until the server says true the page behaves as if the figure feature did not exist: no crop preview,
// no 调整配图 / 补充配图 / 配图缺失, no staging, no wait on a crop.
import { useEffect, useSyncExternalStore } from 'react';
import { getSettings } from '../api';

// The one piece of module state: the flag as last reported by the server.
let enabled = false;
let loading: Promise<boolean> | undefined;
const listeners = new Set<() => void>();

export const figuresEnabled = (): boolean => enabled;

export const setFiguresEnabled = (on: boolean): void => {
  if (on === enabled) return;
  enabled = on;
  listeners.forEach((notify) => notify());
};

// Asks the server once (a failed request is retried next time); never throws, so a caller can simply await it.
export const loadFiguresFlag = (): Promise<boolean> => {
  loading ??= getSettings()
    .then((r) => { setFiguresEnabled(r.features?.figures === true); return enabled; })
    .catch(() => { loading = undefined; return false; });
  return loading;
};

const subscribe = (notify: () => void) => { listeners.add(notify); return () => { listeners.delete(notify); }; };

export const useFiguresEnabled = (): boolean => {
  useEffect(() => { void loadFiguresFlag(); }, []);
  return useSyncExternalStore(subscribe, figuresEnabled, figuresEnabled);
};
