import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { fetchCheckPhoto, openWorksheetInCheck, useCheckPhoto } from '../check/photo-state';
import type { TaskPhoto } from './api';
import type { createTodayStore } from './store';

type Store = ReturnType<typeof createTodayStore>;

const runOpen = (
  store: Store,
  check: ReturnType<typeof useCheckPhoto>,
  navigate: ReturnType<typeof useNavigate>,
  inFlight: { current: boolean },
  day: string,
  id: string,
  photo: TaskPhoto,
) => openWorksheetInCheck({
  photo,
  isBusy: check.isBusy,
  fetchPhoto: fetchCheckPhoto,
  applyPhoto: check.apply,
  navigate: () => void navigate('/check'),
  onError: (message) => store.setPhotoError(day, id, message),
  onClear: () => store.setPhotoError(day, id, undefined),
  inFlight,
});

export const usePhotoCheck = (store: Store) => {
  const navigate = useNavigate();
  const check = useCheckPhoto();
  const inFlight = useRef(false);
  const [checking, setChecking] = useState(false);
  const open = useCallback(async (day: string, id: string, photo: TaskPhoto) => {
    if (inFlight.current) return;
    setChecking(true);
    try { await runOpen(store, check, navigate, inFlight, day, id, photo); }
    finally { setChecking(false); }
  }, [check, navigate, store]);
  return { open, checking };
};
