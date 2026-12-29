import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { CHECK_BUSY_MSG, fetchCheckPhoto, openWorksheetInCheck, useCheckPhoto } from '../check/photo-state';
import type { TaskPhoto } from './api';
import type { createTodayStore } from './store';
import { taskKey } from './writes';

type Store = ReturnType<typeof createTodayStore>;
type Active = { token: number; day: string; key: string; url: string };
type ConfirmTarget = { day: string; id: string; photo: TaskPhoto };
type Refs = { mounted: { current: boolean }; active: { current: Active | null } };
type Setters = { setCheckingDay: (day?: string) => void; setConfirmTarget: (target?: ConfirmTarget) => void };

const isSameTap = (active: Active | null, token: number, day: string, key: string, url: string) =>
  active !== null && active.token === token && active.day === day && active.key === key && active.url === url;

const runOpen = (
  store: Store, check: ReturnType<typeof useCheckPhoto>, navigate: ReturnType<typeof useNavigate>,
  stillHere: () => boolean, onConfirmNeeded: () => void, day: string, id: string, photo: TaskPhoto, allowConfirm: boolean,
) => openWorksheetInCheck({
  photo, allowConfirm, isBusy: check.isBusy, needsConfirm: check.needsConfirm,
  beginCheck: check.beginCheck, snapshot: check.snapshot, stillHere,
  fetchPhoto: fetchCheckPhoto, applyPhoto: check.apply, applyWithStatus: check.applyStatus,
  navigate: () => { if (stillHere()) void navigate('/check'); },
  onError: (message) => { if (stillHere()) store.setPhotoError(day, id, message); },
  onConfirmNeeded: () => { if (stillHere()) onConfirmNeeded(); },
  onClear: () => { if (stillHere()) store.setPhotoError(day, id, undefined); },
  inFlight: { current: false },
});

const clearActive = (refs: Refs, token: number, setCheckingDay: (day?: string) => void) => {
  if (refs.active.current?.token !== token) return;
  refs.active.current = null;
  if (refs.mounted.current) setCheckingDay(undefined);
};

const executeOpen = async (
  store: Store, check: ReturnType<typeof useCheckPhoto>, navigate: ReturnType<typeof useNavigate>,
  refs: Refs, setters: Setters, day: string, id: string, photo: TaskPhoto, allowConfirm: boolean,
) => {
  const key = taskKey(day, id);
  if (!refs.mounted.current) return;
  if (isSameTap(refs.active.current, store.checkToken(), day, key, photo.url)) return;
  store.cancelCheck();
  const token = store.checkToken();
  refs.active.current = { token, day, key, url: photo.url };
  setters.setConfirmTarget(undefined);
  setters.setCheckingDay(day);
  const stillHere = () => refs.mounted.current && store.checkToken() === token;
  try {
    await runOpen(store, check, navigate, stillHere, () => setters.setConfirmTarget({ day, id, photo }), day, id, photo, allowConfirm);
  } finally {
    clearActive(refs, token, setters.setCheckingDay);
  }
};

const usePhotoCheckEffects = (
  store: Store, checkBusy: boolean, mounted: { current: boolean }, active: { current: Active | null },
) => {
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; active.current = null; store.cancelCheck(); };
  }, [active, mounted, store]);
  useEffect(() => { if (!checkBusy) store.clearCheckMessage(CHECK_BUSY_MSG); }, [checkBusy, store]);
};

export const usePhotoCheck = (store: Store) => {
  const navigate = useNavigate();
  const check = useCheckPhoto();
  const mounted = useRef(true);
  const active = useRef<Active | null>(null);
  const [checkingDay, setCheckingDay] = useState<string>();
  const [confirmTarget, setConfirmTarget] = useState<ConfirmTarget>();
  usePhotoCheckEffects(store, check.busy, mounted, active);
  const open = useCallback(
    (day: string, id: string, photo: TaskPhoto, allowConfirm = false) =>
      executeOpen(store, check, navigate, { mounted, active }, { setCheckingDay, setConfirmTarget }, day, id, photo, allowConfirm),
    [check, navigate, store],
  );
  const cancelConfirm = useCallback(() => setConfirmTarget(undefined), []);
  return { open, checkingDay, confirmTarget, cancelConfirm };
};
