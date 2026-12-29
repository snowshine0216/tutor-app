import { expect, it, vi } from 'vitest';
import {
  applyInStore, beginCheckPick, finishCheckPick, isCheckBusy, isCheckPreparing, openWorksheetInCheck, useCheckPhoto,
} from './photo-state';
import type { Photo } from '../photo';
import { keptValue, type Store } from '../keep';

const box = vi.hoisted(() => ({ state: {} as Store }));

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return { ...actual, useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn };
});

vi.mock('../keep', async () => {
  const actual = await vi.importActual<typeof import('../keep')>('../keep');
  return {
    ...actual,
    useKeepStore: () => ({
      all: box.state, read: () => box.state,
      update: (fn: (s: Store) => Store) => { box.state = fn(box.state); },
    }),
  };
});

const photoA: Photo = { base64: 'AAA', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,AAA' };
const photoB: Photo = { base64: 'BBB', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,BBB' };
const photoC: Photo = { base64: 'CCC', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,CCC' };

const makeCheckDeps = (fetchPhoto: () => Promise<Photo>, stillHere = () => true) => {
  const check = useCheckPhoto();
  return {
    photo: { name: 'b.jpg', url: '/api/photos/b.jpg' },
    isBusy: () => isCheckBusy(keptValue(box.state, 'check.phase', 'pick')),
    snapshot: check.snapshot, stillHere, fetchPhoto,
    beginCheck: check.beginCheck,
    applyPhoto: () => false,
    applyWithStatus: (photo: Photo, opts?: Parameters<typeof applyInStore>[2]) =>
      applyInStore({ read: () => box.state, update: (fn) => { box.state = fn(box.state); } }, photo, opts),
    navigate: () => undefined, onError: () => undefined, inFlight: { current: false },
  };
};

const assertEarlierPickSurvives = (token: number) => {
  expect(isCheckPreparing(box.state)).toBe(true);
  const res = finishCheckPick(box.state, token, photoB);
  expect(res.status).toBe('ok');
  expect(res.all['check.photo']).toBe(photoB);
};

it('keeps an earlier 检查作业 pick when 检查这张 fails or is given up', { meta: { guards: ['R391.41'] } }, async () => {
  const start = beginCheckPick({ 'check.phase': 'pick', 'check.photo': photoA });
  box.state = start.all;
  expect(await openWorksheetInCheck(makeCheckDeps(async () => { throw new Error('network'); }))).toBe('failed');
  assertEarlierPickSurvives(start.token!);

  box.state = start.all;
  const flag = { here: true };
  let finish!: (p: Photo) => void;
  const p = openWorksheetInCheck(makeCheckDeps(() => new Promise<Photo>((r) => { finish = r; }), () => flag.here));
  flag.here = false; finish(photoC);
  expect(await p).toBe('stale');
  assertEarlierPickSurvives(start.token!);
});

it('rejects an earlier pick once 检查这张 actually applies, even if the earlier pick finished first', async () => {
  const start = beginCheckPick({ 'check.phase': 'pick', 'check.photo': photoA });
  box.state = start.all;
  const next = await openWorksheetInCheck(makeCheckDeps(async () => photoC));
  expect(next).toBe('opened');
  expect(box.state['check.photo']).toBe(photoC);
  expect(finishCheckPick(box.state, start.token!, photoB).status).toBe('stale');

  box.state = start.all;
  let finishCheck!: (p: Photo) => void;
  const pending = openWorksheetInCheck(makeCheckDeps(() => new Promise<Photo>((r) => { finishCheck = r; })));
  const earlier = finishCheckPick(box.state, start.token!, photoB);
  expect(earlier.status).toBe('ok');
  box.state = earlier.all;
  finishCheck(photoC);
  expect(await pending).toBe('opened');
  expect(box.state['check.photo']).toBe(photoC);
});
