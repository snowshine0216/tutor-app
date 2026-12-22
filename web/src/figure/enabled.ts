import { useEffect, useState } from 'react';
import { getSettings, type FeatureResponse } from '../api';

export const loadFiguresFlag = async (): Promise<boolean> =>
  getSettings().then(r => r.features?.figures === true).catch(() => false);

// A retained sheet may predate a server restart. Recheck on mount, but a newly delivered
// grade or lesson takes precedence even when the earlier settings request is still pending.
export const useFiguresEnabled = (response?: FeatureResponse | null): boolean => {
  const [initial] = useState(response);
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    void loadFiguresFlag().then(on => { if (active) setEnabled(on); });
    return () => { active = false; };
  }, []);
  return response === initial ? enabled : response?.features?.figures === true;
};
