import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { fetchCheckPhoto, openWorksheetInCheck, useCheckPhoto } from '../check/photo-state';
import type { TaskPhoto } from './api';
import type { createTodayStore } from './store';
import { taskKey } from './writes';

type Store = ReturnType<typeof createTodayStore>;
type Active = { seq: number; day: string; key: string; url: string };
type ConfirmTarget = { day: string; id: string; photo: TaskPhoto };
type Refs = {
  mounted: { current: boolean };
  seq: { current: number };
  active: { current: Active | null };
};
type Setters = {
  setCheckingDay: (day?: string) => void;
  setConfirmTarget: (target?: ConfirmTarget) => void;
};

const isSameTap = (active: Active | null, day: string, key: string, url: string) =>
  active !== null && active.day === day && active.key === key && active.url === url;

const runOpen = (
  store: Store, check: ReturnType<typeof useCheckPhoto>, navigate: ReturnType<typeof useNavigate>,
  stillHere: () => boolean, onConfirmNeeded: () => void, day: string, id: string, photo: TaskPhoto, allowConfirm: boolean,
) => openWorksheetInCheck({
  photo, allowConfirm, isBusy: check.isBusy, needsConfirm: check.needsConfirm, snapshot: check.snapshot, stillHere,
  fetchPhoto: fetchCheckPhoto, applyPhoto: check.apply, applyWithStatus: check.applyStatus,
  navigate: () => { if (stillHere()) void navigate('/check'); },
  onError: (message) => { if (stillHere()) store.setPhotoError(day, id, message); },
  onConfirmNeeded: () => { if (stillHere()) onConfirmNeeded(); },
  onClear: () => { if (stillHere()) store.setPhotoError(day, id, undefined); },
  inFlight: { current: false },
});

const clearActive = (refs: Refs, seq: number, setCheckingDay: (day?: string) => void) => {
  if (refs.active.current?.seq !== seq) return;
  refs.active.current = null;
  if (refs.mounted.current) setCheckingDay(undefined);
};

const executeOpen = async (
  store: Store, check: ReturnType<typeof useCheckPhoto>, navigate: ReturnType<typeof useNavigate>,
  refs: Refs, setters: Setters, day: string, id: string, photo: TaskPhoto, allowConfirm: boolean,
) => {
  const key = taskKey(day, id);
  if (!refs.mounted.current || !store.snapshot().visible || store.snapshot().day !== day) return;
  if (isSameTap(refs.active.current, day, key, photo.url)) return;
  refs.seq.current += 1;
  const seq = refs.seq.current;
  refs.active.current = { seq, day, key, url: photo.url };
  setters.setConfirmTarget(undefined);
  setters.setCheckingDay(day);
  const stillHere = () => refs.mounted.current && refs.active.current?.seq === seq
    && store.snapshot().visible && store.snapshot().day === day;
  try {
    await runOpen(store, check, navigate, stillHere, () => setters.setConfirmTarget({ day, id, photo }), day, id, photo, allowConfirm);
  } finally {
    clearActive(refs, seq, setters.setCheckingDay);
  }
};

export const usePhotoCheck = (store: Store) => {
  const navigate = useNavigate();
  const check = useCheckPhoto();
  const mounted = useRef(true);
  const seq = useRef(0);
  const active = useRef<Active | null>(null);
  const [checkingDay, setCheckingDay] = useState<string>();
  const [confirmTarget, setConfirmTarget] = useState<ConfirmTarget>();
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; active.current = null; }; }, []);
  const open = useCallback(
    (day: string, id: string, photo: TaskPhoto, allowConfirm = false) =>
      executeOpen(store, check, navigate, { mounted, seq, active }, { setCheckingDay, setConfirmTarget }, day, id, photo, allowConfirm),
    [check, navigate, store],
  );
  const cancelConfirm = useCallback(() => setConfirmTarget(undefined), []);
  return { open, checkingDay, confirmTarget, cancelConfirm };
};
