import { expect, it } from 'vitest';
import { applyCheckPhoto, isCheckBusy, openWorksheetInCheck } from './photo-state';
import type { Photo } from '../photo';
import type { Store } from '../keep';

const photoA: Photo = { base64: 'AAA', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,AAA' };
const photoB: Photo = { base64: 'BBB', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,BBB' };

const baseStore = (phase: string): Store => ({
  'check.photo': photoA,
  'check.subject': 'math',
  'check.phase': phase,
  'check.res': { worksheetId: 'w1', subject: 'math', title: '口算', items: [] },
  'check.edits': { 0: '12' },
  'check.status': '旧状态',
  'check.ex': { '0:zh': { explain_zh: '旧讲解' } },
  'check.exPending': ['0:zh'],
  'check.exFailed': ['1:zh'],
});

it('does not touch kept check state during reading or marking', { meta: { guards: ['R391.1'] } }, () => {
  for (const phase of ['reading', 'marking'] as const) {
    expect(isCheckBusy(phase)).toBe(true);
    const before = baseStore(phase);
    const result = applyCheckPhoto(before, photoB);
    expect(result.busy).toBe(true);
    expect(result.all).toBe(before);
  }
});

it('matches onFile reset exactly in every non-busy phase', { meta: { guards: ['R391.2'] } }, () => {
  for (const phase of ['pick', 'confirm', 'done', 'notes'] as const) {
    expect(isCheckBusy(phase)).toBe(false);
    const before = baseStore(phase);
    const onFileResult: Store = { ...before, 'check.photo': photoB, 'check.res': null, 'check.phase': 'pick', 'check.status': '' };
    const result = applyCheckPhoto(before, photoB);
    expect(result.busy).toBe(false);
    expect(result.all).toEqual(onFileResult);
  }
});

it('reports busy without fetching when check is reading or marking', { meta: { guards: ['R391.3'] } }, async () => {
  let fetched = 0;
  let navigated = 0;
  const errors: string[] = [];
  const res = await openWorksheetInCheck({
    photo: { name: 'a.jpg', url: '/api/photos/a.jpg' },
    isBusy: () => true,
    fetchPhoto: async () => { fetched += 1; return photoB; },
    applyPhoto: () => false,
    navigate: () => { navigated += 1; },
    onError: (msg) => errors.push(msg),
    inFlight: { current: false },
  });
  expect(res).toBe('busy');
  expect(fetched).toBe(0);
  expect(navigated).toBe(0);
  expect(errors).toEqual(['检查作业正在看另一张，等一下再来。']);
});

it('reports failure when the photo cannot be loaded and never navigates', async () => {
  let navigated = 0;
  const errors: string[] = [];
  const inFlight = { current: false };
  const res = await openWorksheetInCheck({
    photo: { name: 'a.jpg', url: '/api/photos/a.jpg' },
    isBusy: () => false,
    fetchPhoto: async () => { throw new Error('network'); },
    applyPhoto: () => true,
    navigate: () => { navigated += 1; },
    onError: (msg) => errors.push(msg),
    inFlight,
  });
  expect(res).toBe('failed');
  expect(navigated).toBe(0);
  expect(inFlight.current).toBe(false);
  expect(errors).toEqual(['照片没有打开。请再试一次。']);
});

const makeDoubleTap = () => {
  let finish!: (p: Photo) => void;
  const counts = { fetches: 0, applies: 0, navs: 0 };
  const inFlight = { current: false };
  const deps = {
    photo: { name: 'a.jpg', url: '/api/photos/a.jpg' },
    isBusy: () => false,
    fetchPhoto: () => { counts.fetches += 1; return new Promise<Photo>((resolve) => { finish = resolve; }); },
    applyPhoto: () => { counts.applies += 1; return true; },
    navigate: () => { counts.navs += 1; },
    onError: () => undefined,
    inFlight,
  };
  return { deps, counts, inFlight, resolve: (p: Photo) => finish(p) };
};

it('handles a double tap by opening the photo only once', { meta: { guards: ['R391.4'] } }, async () => {
  const { deps, counts, inFlight, resolve } = makeDoubleTap();
  const first = openWorksheetInCheck(deps);
  const second = openWorksheetInCheck(deps);
  expect(await second).toBe('duplicate');
  resolve(photoB);
  expect(await first).toBe('opened');
  expect(counts).toEqual({ fetches: 1, applies: 1, navs: 1 });
  expect(inFlight.current).toBe(false);
});

it('drops a slow 检查这张 result when the user is no longer where she tapped', { meta: { guards: ['R391.9'] } }, async () => {
  const state: { here: boolean; finish: (p: Photo) => void } = { here: true, finish: () => undefined };
  const calls = { apply: 0, nav: 0, err: 0, clear: 0 };
  const deps = {
    photo: { name: 'a.jpg', url: '/api/photos/a.jpg' },
    isBusy: () => false, stillHere: () => state.here,
    fetchPhoto: () => new Promise<Photo>((resolve) => { state.finish = resolve; }),
    applyPhoto: () => { calls.apply += 1; return true; },
    navigate: () => { calls.nav += 1; }, onError: () => { calls.err += 1; },
    onClear: () => { calls.clear += 1; }, inFlight: { current: false },
  };
  const promise = openWorksheetInCheck(deps);
  state.here = false;
  state.finish(photoB);
  expect(await promise).toBe('stale');
  expect(calls).toEqual({ apply: 0, nav: 0, err: 0, clear: 0 });
});

it('asks before replacing an unconfirmed reading and never replaces newer check state', { meta: { guards: ['R391.10'] } }, () => {
  const confirmState = baseStore('confirm');
  const asked = applyCheckPhoto(confirmState, photoB, { allowConfirm: false });
  expect(asked.all).toBe(confirmState);
  expect(asked.status).toBe('confirm');
  const replaced = applyCheckPhoto(confirmState, photoB, { allowConfirm: true });
  expect(replaced.status).toBe('ok');
  expect(replaced.all['check.photo']).toBe(photoB);

  const before = baseStore('pick');
  const changedPhoto = { ...before, 'check.photo': { ...photoA } };
  expect(applyCheckPhoto(changedPhoto, photoB, { expected: { photo: photoA, phase: 'pick', res: before['check.res'], edits: before['check.edits'] } }).status).toBe('stale');
  const startedReading = { ...before, 'check.phase': 'reading' };
  expect(applyCheckPhoto(startedReading, photoB, { expected: { photo: photoA, phase: 'pick', res: before['check.res'], edits: before['check.edits'] } }).status).toBe('stale');
  const editedAnswers = { ...confirmState, 'check.edits': { 0: '99' } };
  expect(applyCheckPhoto(editedAnswers, photoB, { allowConfirm: true, expected: { photo: photoA, phase: 'confirm', res: confirmState['check.res'], edits: confirmState['check.edits'] } }).status).toBe('stale');
});
