// Shared check photo handoff so Check.onFile and 今天's 检查这张 update the exact same kept keys.
import { useCallback } from 'react';
import { keptValue, useKeepStore, type Store } from '../keep';
import { blobToPhoto, type Photo } from '../photo';

type CheckPhase = 'pick' | 'reading' | 'confirm' | 'marking' | 'done' | 'notes';
type CheckSnapshot = { photo: unknown; phase: unknown; res: unknown; edits: unknown; lastPick?: unknown };
type ApplyStatus = 'ok' | 'busy' | 'confirm' | 'stale';
type OpenStatus = 'opened' | 'busy' | 'confirm' | 'failed' | 'duplicate' | 'stale';
type ApplyOptions = { allowConfirm?: boolean; expected?: CheckSnapshot; expectedPickSeq?: number; bumpPick?: boolean };

export const CHECK_BUSY_MSG = '检查作业正在看另一张，等一下再来。';
export const CHECK_LOAD_FAILED_MSG = '照片没有打开。请再试一次。';
export const CHECK_PREPARING_MSG = '正在准备照片…';
export const CHECK_CONFIRM_MSG = '检查作业里还有一张没看完，换成这张吗？';

export const isCheckBusy = (phase: CheckPhase): boolean => phase === 'reading' || phase === 'marking';
const phaseOf = (all: Store) => keptValue<CheckPhase>(all, 'check.phase', 'pick');
const pickSeqOf = (all: Store) => keptValue<number>(all, 'check.pickSeq', 0);

export const isCheckPreparing = (all: Store): boolean => {
  const preparing = keptValue<number | null>(all, 'check.preparingSeq', null);
  return preparing !== null && preparing === pickSeqOf(all);
};

const checkSnapshot = (all: Store): CheckSnapshot => ({
  photo: all['check.photo'], phase: all['check.phase'], res: all['check.res'], edits: all['check.edits'],
  lastPick: all['check.lastPick'],
});

const sameCheckState = (a: CheckSnapshot, b: CheckSnapshot, opt?: ApplyOptions): boolean => {
  if (opt?.bumpPick && opt.expectedPickSeq !== undefined && b.lastPick === opt.expectedPickSeq
    && a.lastPick !== opt.expectedPickSeq && b.phase === 'pick' && Object.is(a.edits, b.edits)) return true;
  return Object.is(a.photo, b.photo) && Object.is(a.phase, b.phase)
    && Object.is(a.res, b.res) && Object.is(a.edits, b.edits);
};

export const applyCheckPhoto = (
  all: Store, photo: Photo, options?: ApplyOptions,
): { all: Store; busy: boolean; status: ApplyStatus } => {
  if (options?.expectedPickSeq !== undefined && pickSeqOf(all) !== options.expectedPickSeq) {
    return { all, busy: false, status: 'stale' };
  }
  if (options?.expected && !sameCheckState(options.expected, checkSnapshot(all), options)) {
    return { all, busy: false, status: 'stale' };
  }
  const phase = phaseOf(all);
  if (isCheckBusy(phase)) return { all, busy: true, status: 'busy' };
  if (phase === 'confirm' && options?.allowConfirm === false) return { all, busy: false, status: 'confirm' };
  const seq = options?.bumpPick ? { 'check.pickSeq': pickSeqOf(all) + 1, 'check.preparingSeq': null } : {};
  return {
    busy: false, status: 'ok',
    all: { ...all, 'check.photo': photo, 'check.res': null, 'check.phase': 'pick', 'check.status': '', ...seq },
  };
};

export const beginCheckPick = (all: Store): { all: Store; token?: number } => {
  if (isCheckBusy(phaseOf(all))) return { all };
  const token = pickSeqOf(all) + 1;
  return { token, all: { ...all, 'check.pickSeq': token, 'check.preparingSeq': token } };
};

export const finishCheckPick = (all: Store, token: number, photo: Photo) => {
  const next = applyCheckPhoto(all, photo, { expectedPickSeq: token });
  if (next.status !== 'ok') return next;
  return { ...next, all: { ...next.all, 'check.preparingSeq': null, 'check.lastPick': token } };
};

export const failCheckPick = (all: Store, token: number): Store =>
  pickSeqOf(all) !== token ? all : { ...all, 'check.preparingSeq': null, 'check.status': CHECK_LOAD_FAILED_MSG };

export const bumpCheckPick = (all: Store): { all: Store; token: number } => {
  const token = pickSeqOf(all) + 1;
  return { token, all: { ...all, 'check.pickSeq': token } };
};

export const resetCheckState = (all: Store): Store => ({
  ...all, 'check.photo': null, 'check.res': null, 'check.phase': 'pick', 'check.status': '',
  'check.pickSeq': pickSeqOf(all) + 1, 'check.preparingSeq': null,
});

export const applyInStore = (
  store: Pick<ReturnType<typeof useKeepStore>, 'read' | 'update'>, photo: Photo, options?: ApplyOptions,
): ApplyStatus => {
  const next = applyCheckPhoto(store.read(), photo, options);
  if (next.status !== 'ok') return next.status;
  const all = 'check.preparingSeq' in next.all ? { ...next.all, 'check.preparingSeq': null } : next.all;
  store.update(() => all);
  return next.status;
};

const usePickActions = (store: ReturnType<typeof useKeepStore>) => {
  const beginPick = useCallback(() => {
    const next = beginCheckPick(store.read());
    if (next.token !== undefined) store.update(() => next.all);
    return next.token;
  }, [store]);
  const beginCheck = useCallback(() => pickSeqOf(store.read()), [store]);
  const finishPick = useCallback((token: number, photo: Photo): ApplyStatus => {
    const next = finishCheckPick(store.read(), token, photo);
    if (next.status === 'ok') store.update(() => next.all);
    return next.status;
  }, [store]);
  const failPick = useCallback((token: number) => store.update((all) => failCheckPick(all, token)), [store]);
  const reset = useCallback(() => store.update(resetCheckState), [store]);
  return { beginPick, beginCheck, finishPick, failPick, reset };
};

export const useCheckPhoto = () => {
  const store = useKeepStore();
  const isBusy = useCallback(() => isCheckBusy(phaseOf(store.read())), [store]);
  const isPreparing = useCallback(() => isCheckPreparing(store.read()), [store]);
  const needsConfirm = useCallback(() => phaseOf(store.read()) === 'confirm', [store]);
  const snapshot = useCallback(() => checkSnapshot(store.read()), [store]);
  const applyStatus = useCallback((photo: Photo, options?: ApplyOptions) => applyInStore(store, photo, options), [store]);
  const apply = useCallback((photo: Photo): boolean => applyStatus(photo) === 'ok', [applyStatus]);
  const picks = usePickActions(store);
  return {
    busy: isCheckBusy(phaseOf(store.all)), preparing: isCheckPreparing(store.all),
    isBusy, isPreparing, needsConfirm, snapshot, applyStatus, apply, ...picks,
  };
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
  beginCheck?: () => number;
  snapshot?: () => CheckSnapshot;
  stillHere?: () => boolean;
  fetchPhoto: (url: string) => Promise<Photo>;
  applyPhoto: (photo: Photo) => boolean;
  applyWithStatus?: (photo: Photo, options: ApplyOptions) => ApplyStatus;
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

const loadAndOpen = async (deps: OpenCheckDeps, expected?: CheckSnapshot, expectedPickSeq?: number): Promise<OpenStatus> => {
  const stillHere = deps.stillHere ?? (() => true);
  let photo: Photo;
  try { photo = await deps.fetchPhoto(deps.photo.url); }
  catch { if (!stillHere()) return 'stale'; deps.onError(CHECK_LOAD_FAILED_MSG); return 'failed'; }
  if (!stillHere()) return 'stale';
  const options: ApplyOptions = {
    allowConfirm: deps.allowConfirm ?? !deps.needsConfirm, expected, expectedPickSeq,
    bumpPick: deps.beginCheck !== undefined,
  };
  const status = deps.applyWithStatus ? deps.applyWithStatus(photo, options) : (deps.applyPhoto(photo) ? 'ok' : 'busy');
  return finishApply(deps, status);
};

export const openWorksheetInCheck = async (deps: OpenCheckDeps): Promise<OpenStatus> => {
  const stillHere = deps.stillHere ?? (() => true);
  if (deps.inFlight.current) return 'duplicate';
  if (deps.isBusy()) { if (stillHere()) deps.onError(CHECK_BUSY_MSG); return 'busy'; }
  if (!deps.allowConfirm && deps.needsConfirm?.()) { if (stillHere()) deps.onConfirmNeeded?.(); return 'confirm'; }
  const pickSeq = deps.beginCheck?.();
  const expected = deps.snapshot?.();
  deps.inFlight.current = true;
  try { return await loadAndOpen(deps, expected, pickSeq); }
  finally { deps.inFlight.current = false; }
};
