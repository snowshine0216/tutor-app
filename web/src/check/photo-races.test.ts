import { expect, it } from 'vitest';
import {
  applyCheckPhoto, applyInStore, beginCheckPick, bumpCheckPick, CHECK_BUSY_MSG,
  CHECK_LOAD_FAILED_MSG, failCheckPick, finishCheckPick, isCheckBusy, isCheckPreparing,
  openWorksheetInCheck, resetCheckState,
} from './photo-state';
import { clearCheckMessagesMatching } from '../today/photo-store-ops';
import type { Photo } from '../photo';
import type { Store } from '../keep';

const photoA: Photo = { base64: 'AAA', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,AAA' };
const photoB: Photo = { base64: 'BBB', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,BBB' };
const photoC: Photo = { base64: 'CCC', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,CCC' };

const makeDeferredKeep = (initial: Store) => {
  const box = { state: initial, queued: [] as ((s: Store) => Store)[] };
  return {
    read: () => box.state,
    update: (fn: (s: Store) => Store) => { box.queued.push(fn); },
    flush: () => {
      const fns = [...box.queued];
      box.queued = [];
      for (const fn of fns) box.state = fn(box.state);
    },
    get: () => box.state,
  };
};

it('does not read handoff outcome from a deferred React state updater', { meta: { guards: ['R391.24'] } }, async () => {
  const keep = makeDeferredKeep({ 'check.phase': 'pick', 'check.photo': photoA });
  let navigated = 0;
  const result = await openWorksheetInCheck({
    photo: { name: 'b.jpg', url: '/api/photos/b.jpg' },
    isBusy: () => isCheckBusy((keep.read()['check.phase'] ?? 'pick') as 'pick'),
    stillHere: () => true,
    fetchPhoto: async () => photoB,
    applyPhoto: () => false,
    applyWithStatus: (photo, options) => applyInStore(keep, photo, options),
    navigate: () => { navigated += 1; },
    onError: () => undefined,
    inFlight: { current: false },
  });
  expect(result).toBe('opened');
  expect(navigated).toBe(1);
  keep.flush();
  expect(keep.get()['check.photo']).toBe(photoB);
});

it('rejects earlier file, camera, or 检查这张 choices whatever finishes first', { meta: { guards: ['R391.25'] } }, () => {
  const start = beginCheckPick({ 'check.phase': 'pick', 'check.photo': photoA });
  expect(isCheckPreparing(start.all)).toBe(true);
  const camera = beginCheckPick(start.all);
  const fromToday = bumpCheckPick(camera.all);
  expect(isCheckPreparing(fromToday.all)).toBe(false);
  const applied = applyCheckPhoto(fromToday.all, photoC, { expectedPickSeq: fromToday.token });
  expect(applied.status).toBe('ok');
  expect(applied.all['check.photo']).toBe(photoC);
  expect(finishCheckPick(applied.all, start.token!, photoB).status).toBe('stale');
  expect(finishCheckPick(applied.all, camera.token!, photoA).status).toBe('stale');
  expect(applied.all['check.photo']).toBe(photoC);
  const afterReset = resetCheckState(start.all);
  expect(finishCheckPick(afterReset, start.token!, photoB).status).toBe('stale');
  expect(isCheckPreparing(afterReset)).toBe(false);
});

it('keeps the earlier photo and reports failure when preparing fails', { meta: { guards: ['R391.26'] } }, () => {
  const start = beginCheckPick({ 'check.phase': 'pick', 'check.photo': photoA, 'check.status': '' });
  expect(isCheckPreparing(start.all)).toBe(true);
  const failed = failCheckPick(start.all, start.token!);
  expect(isCheckPreparing(failed)).toBe(false);
  expect(failed['check.photo']).toBe(photoA);
  expect(failed['check.status']).toBe(CHECK_LOAD_FAILED_MSG);
  const next = beginCheckPick(start.all);
  expect(failCheckPick(next.all, start.token!)).toBe(next.all);
  expect(isCheckPreparing(next.all)).toBe(true);
});

it('clears only the busy check message when the other check finishes', { meta: { guards: ['R391.38'] } }, () => {
  const msgs = { '2026-12-28/t1': CHECK_BUSY_MSG, '2026-12-28/t2': CHECK_LOAD_FAILED_MSG };
  expect(clearCheckMessagesMatching(msgs, CHECK_BUSY_MSG)).toEqual({ '2026-12-28/t2': CHECK_LOAD_FAILED_MSG });
  expect(clearCheckMessagesMatching({ '2026-12-28/t2': CHECK_LOAD_FAILED_MSG }, CHECK_BUSY_MSG)).toBeUndefined();
});
