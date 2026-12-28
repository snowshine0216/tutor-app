// Shared check photo handoff so Check.onFile and 今天's 检查这张 update the exact same kept keys.
import { useCallback } from 'react';
import { keptValue, useKeepStore, type Store } from '../keep';
import { blobToPhoto, type Photo } from '../photo';

type CheckPhase = 'pick' | 'reading' | 'confirm' | 'marking' | 'done' | 'notes';
const CHECK_BUSY_MSG = '检查作业正在看另一张，等一下再来。';
const CHECK_LOAD_FAILED_MSG = '照片没有打开。请再试一次。';

export const isCheckBusy = (phase: CheckPhase): boolean => phase === 'reading' || phase === 'marking';

export const applyCheckPhoto = (all: Store, photo: Photo): { all: Store; busy: boolean } => {
  const phase = keptValue<CheckPhase>(all, 'check.phase', 'pick');
  if (isCheckBusy(phase)) return { all, busy: true };
  return {
    busy: false,
    all: { ...all, 'check.photo': photo, 'check.res': null, 'check.phase': 'pick', 'check.status': '' },
  };
};

export const useCheckPhoto = () => {
  const store = useKeepStore();
  const isBusy = useCallback(
    () => isCheckBusy(keptValue<CheckPhase>(store.read(), 'check.phase', 'pick')),
    [store],
  );
  const apply = useCallback((photo: Photo): boolean => {
    if (applyCheckPhoto(store.read(), photo).busy) return false;
    store.update((all) => applyCheckPhoto(all, photo).all);
    return true;
  }, [store]);
  return { isBusy, apply };
};

export const fetchCheckPhoto = async (url: string): Promise<Photo> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('photo fetch failed');
  const blob = await response.blob();
  if (!blob.size || (blob.type && !blob.type.startsWith('image/'))) throw new Error('invalid photo');
  return blobToPhoto(blob);
};

type OpenCheckDeps = {
  photo: { name: string; url: string };
  isBusy: () => boolean;
  fetchPhoto: (url: string) => Promise<Photo>;
  applyPhoto: (photo: Photo) => boolean;
  navigate: () => void;
  onError: (message: string) => void;
  onClear?: () => void;
  inFlight: { current: boolean };
};

export const openWorksheetInCheck = async (deps: OpenCheckDeps): Promise<'opened' | 'busy' | 'failed' | 'duplicate'> => {
  if (deps.inFlight.current) return 'duplicate';
  if (deps.isBusy()) { deps.onError(CHECK_BUSY_MSG); return 'busy'; }
  deps.inFlight.current = true;
  try {
    return await loadAndOpen(deps);
  } finally {
    deps.inFlight.current = false;
  }
};

const loadAndOpen = async (deps: OpenCheckDeps): Promise<'opened' | 'busy' | 'failed'> => {
  let photo: Photo;
  try { photo = await deps.fetchPhoto(deps.photo.url); }
  catch { deps.onError(CHECK_LOAD_FAILED_MSG); return 'failed'; }
  if (!deps.applyPhoto(photo)) { deps.onError(CHECK_BUSY_MSG); return 'busy'; }
  deps.onClear?.();
  deps.navigate();
  return 'opened';
};
