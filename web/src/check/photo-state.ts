// Shared check photo handoff so Check.onFile and 今天's 检查这张 update the exact same kept keys.
import { useCallback } from 'react';
import { keptValue, useKeepStore, type Store } from '../keep';
import { blobToPhoto, type Photo } from '../photo';

type CheckPhase = 'pick' | 'reading' | 'confirm' | 'marking' | 'done' | 'notes';
type CheckSnapshot = { photo: unknown; phase: unknown; res: unknown; edits: unknown };
type ApplyStatus = 'ok' | 'busy' | 'confirm' | 'stale';
type OpenStatus = 'opened' | 'busy' | 'confirm' | 'failed' | 'duplicate' | 'stale';

const CHECK_BUSY_MSG = '检查作业正在看另一张，等一下再来。';
const CHECK_LOAD_FAILED_MSG = '照片没有打开。请再试一次。';
export const CHECK_CONFIRM_MSG = '检查作业里还有一张没看完，换成这张吗？';

export const isCheckBusy = (phase: CheckPhase): boolean => phase === 'reading' || phase === 'marking';

const checkSnapshot = (all: Store): CheckSnapshot => ({
  photo: all['check.photo'],
  phase: all['check.phase'],
  res: all['check.res'],
  edits: all['check.edits'],
});

const sameCheckState = (a: CheckSnapshot, b: CheckSnapshot): boolean =>
  Object.is(a.photo, b.photo) && Object.is(a.phase, b.phase)
  && Object.is(a.res, b.res) && Object.is(a.edits, b.edits);

export const applyCheckPhoto = (
  all: Store, photo: Photo, options?: { allowConfirm?: boolean; expected?: CheckSnapshot },
): { all: Store; busy: boolean; status: ApplyStatus } => {
  if (options?.expected && !sameCheckState(options.expected, checkSnapshot(all))) {
    return { all, busy: false, status: 'stale' };
  }
  const phase = keptValue<CheckPhase>(all, 'check.phase', 'pick');
  if (isCheckBusy(phase)) return { all, busy: true, status: 'busy' };
  if (phase === 'confirm' && options?.allowConfirm === false) return { all, busy: false, status: 'confirm' };
  return {
    busy: false,
    status: 'ok',
    all: { ...all, 'check.photo': photo, 'check.res': null, 'check.phase': 'pick', 'check.status': '' },
  };
};

const applyInStore = (
  store: ReturnType<typeof useKeepStore>, photo: Photo, options?: { allowConfirm?: boolean; expected?: CheckSnapshot },
): ApplyStatus => {
  const check = applyCheckPhoto(store.read(), photo, options);
  if (check.status !== 'ok') return check.status;
  const outcome = { status: 'stale' as ApplyStatus };
  store.update((all) => {
    const next = applyCheckPhoto(all, photo, options);
    outcome.status = next.status;
    return next.all;
  });
  return outcome.status;
};

export const useCheckPhoto = () => {
  const store = useKeepStore();
  const isBusy = useCallback(() => isCheckBusy(keptValue<CheckPhase>(store.read(), 'check.phase', 'pick')), [store]);
  const needsConfirm = useCallback(() => keptValue<CheckPhase>(store.read(), 'check.phase', 'pick') === 'confirm', [store]);
  const snapshot = useCallback(() => checkSnapshot(store.read()), [store]);
  const applyStatus = useCallback(
    (photo: Photo, options?: { allowConfirm?: boolean; expected?: CheckSnapshot }) => applyInStore(store, photo, options),
    [store],
  );
  const apply = useCallback((photo: Photo): boolean => applyStatus(photo) === 'ok', [applyStatus]);
  return { isBusy, needsConfirm, snapshot, applyStatus, apply };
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
  needsConfirm?: () => boolean;
  allowConfirm?: boolean;
  snapshot?: () => CheckSnapshot;
  stillHere?: () => boolean;
  fetchPhoto: (url: string) => Promise<Photo>;
  applyPhoto: (photo: Photo) => boolean;
  applyWithStatus?: (photo: Photo, options: { allowConfirm?: boolean; expected?: CheckSnapshot }) => ApplyStatus;
  navigate: () => void;
  onError: (message: string) => void;
  onConfirmNeeded?: () => void;
  onClear?: () => void;
  inFlight: { current: boolean };
};

const finishApply = (deps: OpenCheckDeps, status: ApplyStatus): OpenStatus => {
  if (status === 'stale') return 'stale';
  if (status === 'busy') { deps.onError(CHECK_BUSY_MSG); return 'busy'; }
  if (status === 'confirm') { deps.onConfirmNeeded?.(); return 'confirm'; }
  deps.onClear?.();
  deps.navigate();
  return 'opened';
};

const loadAndOpen = async (deps: OpenCheckDeps, expected?: CheckSnapshot): Promise<OpenStatus> => {
  const stillHere = deps.stillHere ?? (() => true);
  let photo: Photo;
  try { photo = await deps.fetchPhoto(deps.photo.url); }
  catch { if (!stillHere()) return 'stale'; deps.onError(CHECK_LOAD_FAILED_MSG); return 'failed'; }
  if (!stillHere()) return 'stale';
  const status = deps.applyWithStatus
    ? deps.applyWithStatus(photo, { allowConfirm: deps.allowConfirm ?? !deps.needsConfirm, expected })
    : (deps.applyPhoto(photo) ? 'ok' : 'busy');
  return finishApply(deps, status);
};

export const openWorksheetInCheck = async (deps: OpenCheckDeps): Promise<OpenStatus> => {
  const stillHere = deps.stillHere ?? (() => true);
  if (deps.inFlight.current) return 'duplicate';
  if (deps.isBusy()) { if (stillHere()) deps.onError(CHECK_BUSY_MSG); return 'busy'; }
  if (!deps.allowConfirm && deps.needsConfirm?.()) { if (stillHere()) deps.onConfirmNeeded?.(); return 'confirm'; }
  const expected = deps.snapshot?.();
  deps.inFlight.current = true;
  try { return await loadAndOpen(deps, expected); }
  finally { deps.inFlight.current = false; }
};
