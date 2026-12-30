// Keep-backed photo read, retake backup and restore helpers for pages/Read.tsx (T159 part 1).
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Lesson } from '@tutor/shared';
import { readPhoto, type FeatureResponse } from '../api';
import { keptValue, useKeepStore, useKept, type Store } from '../keep';
import { photoErrorText } from '../photo-feedback';
import { shrinkPhoto, type Photo } from '../photo';
import { pruneFollowUpInStore } from './followup-keep';
import { markSeenIn, restoreWholePage, wholePageBackup, type SavedWholePage } from './question-list';

type Req = { start: () => { signal: AbortSignal; current: () => boolean }; cancel: () => void };

const useLatestRequest = (wait: (on: boolean) => void): Req => {
  const requestId = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);
  const cancel = () => { requestId.current += 1; controllerRef.current?.abort(); controllerRef.current = null; };
  useEffect(() => () => { cancel(); wait(false); }, [wait]);
  const start = () => {
    const mine = ++requestId.current;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    return { signal: controller.signal, current: () => mine === requestId.current };
  };
  return { start, cancel };
};

const useReadState = () => {
  const keep = useKeepStore();
  const [photo, setPhoto] = useKept<Photo | null>('read.photo', null);
  const [lesson, setLesson] = useKept<(Lesson & FeatureResponse) | null>('read.lesson', null);
  const [wholePage, setWholePage] = useKept<SavedWholePage | null>('read.wholePage', null);
  const [seenMap, setSeenMap] = useKept<Record<string, number[]>>('read.seen', {});
  const [focus, setFocus] = useKept('read.focus', '');
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  return { keep, photo, setPhoto, lesson, setLesson, wholePage, setWholePage, seenMap, setSeenMap, focus, setFocus, busy, wait, error, fail };
};

type State = ReturnType<typeof useReadState>;

const keepIdsFor = (all: Store, lessonId: string) => {
  const wp = keptValue<SavedWholePage | null>(all, 'read.wholePage', null);
  return wp ? [lessonId, wp.lesson.id] : [lessonId];
};

const prepareRead = (s: State, stopSpeech: () => void, file?: File, retakeLabel?: string) => {
  const nextFocus = retakeLabel ?? s.focus;
  if (retakeLabel) {
    const backup = wholePageBackup(s.keep.read());
    if (backup) s.setWholePage(backup);
    s.setFocus(nextFocus);
    s.keep.update((all) => pruneFollowUpInStore(all, backup ? [backup.lesson.id] : []));
  } else if (file) {
    s.setWholePage(null);
    s.keep.update((all) => pruneFollowUpInStore(all, []));
  }
  stopSpeech(); s.wait(true); s.fail(''); s.setLesson(null);
  return nextFocus;
};

const runRead = async (s: State, req: Req, stopSpeech: () => void, file?: File, retakeLabel?: string) => {
  const { signal, current } = req.start();
  const nextFocus = prepareRead(s, stopSpeech, file, retakeLabel);
  try {
    const source = file ? await shrinkPhoto(file) : s.photo;
    if (!current() || !source) return;
    s.setPhoto(source);
    const next = await readPhoto(source, nextFocus, signal);
    if (current()) s.keep.update((all) => pruneFollowUpInStore({ ...all, 'read.lesson': next }, keepIdsFor(all, next.id)));
  } catch (e) {
    if (!current() || signal.aborted) return;
    s.fail(photoErrorText(e));
  } finally { if (current()) s.wait(false); }
};

const doRestore = (s: State, req: Req, stopSpeech: () => void) => {
  const saved = keptValue<SavedWholePage | null>(s.keep.read(), 'read.wholePage', null);
  if (!saved) return;
  req.cancel(); stopSpeech(); s.wait(false); s.fail('');
  s.keep.update((all) => restoreWholePage(all, saved));
};

export const useReadPage = (stopSpeech: () => void) => {
  const s = useReadState();
  const req = useLatestRequest(s.wait);
  const { lesson, setSeenMap } = s;
  const markSeen = useCallback((n: number) => setSeenMap((prev) => markSeenIn(prev, lesson?.id ?? '', n)), [lesson?.id, setSeenMap]);
  return {
    photo: s.photo, lesson, wholePage: s.wholePage, seen: lesson ? s.seenMap[lesson.id] ?? [] : [],
    focus: s.focus, setFocus: s.setFocus, busy: s.busy, error: s.error, markSeen,
    read: (file?: File, retakeLabel?: string) => runRead(s, req, stopSpeech, file, retakeLabel),
    restore: () => doRestore(s, req, stopSpeech),
  };
};
