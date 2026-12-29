import { describe, expect, it } from 'vitest';
import type { AttemptRow } from '../api';
import type { Photo } from '../photo';
import { handlePickedFile } from './AttemptPhotoField';
import { reducePhotoDraft } from './attempt-photo';
import { applyAddPhotoEvent, applyEditPhotoEvent, matchesPhotoOwner, type PhotoOwner } from './draft-save';
import { freshAddKept, freshEditKept, type AddKeptState, type EditKeptState } from './draft-store';

const rowOf = (id: string, question: string): AttemptRow => ({
  id, ts: 1, day: '2026-12-29', source: 'practice', subject: 'math', skill: '口算',
  question, student: '3', correct: '2', right: false, err: 'careless',
  photo: { url: '/api/photos/existing.jpg' },
});

const photoOf = (tag: string): Photo => ({
  base64: `BASE64-${tag}`, mime: 'image/jpeg', dataUrl: `data:image/jpeg;base64,${tag}`,
});

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

const makeEditHarness = (row: AttemptRow) => {
  let cur: EditKeptState | null = freshEditKept(row);
  let reading = false;
  const startPick = (): PhotoOwner => {
    const c = cur!, pickSeq = c.photoSeq + 1;
    cur = { ...c, photoSeq: pickSeq };
    return { id: c.row.id, openId: c.openId, pickSeq };
  };
  const onChange = (ev: Parameters<typeof reducePhotoDraft>[1], owner?: PhotoOwner) => {
    cur = applyEditPhotoEvent(cur, owner, (p) => ({ ...p, draft: reducePhotoDraft(p.draft, ev) }));
  };
  const onError = (photoError: string, owner?: PhotoOwner) => { cur = applyEditPhotoEvent(cur, owner, (p) => ({ ...p, photoError })); };
  const onReading = (r: boolean, owner?: PhotoOwner) => {
    if (cur && matchesPhotoOwner({ id: cur.row.id, openId: cur.openId, photoSeq: cur.photoSeq }, owner)) reading = r;
  };
  const reopen = (nextRow: AttemptRow) => { cur = freshEditKept(nextRow); reading = false; };
  const remove = () => { const o = startPick(); onError('', o); onChange({ type: 'remove' }, o); };
  return { get: () => cur, isReading: () => reading, startPick, onChange, onError, onReading, reopen, remove };
};

const makeAddHarness = () => {
  let cur: AddKeptState = freshAddKept(true);
  let reading = false;
  const startPick = (): PhotoOwner => {
    const pickSeq = cur.photoSeq + 1;
    cur = { ...cur, photoSeq: pickSeq };
    return { id: cur.id, openId: cur.openId, pickSeq };
  };
  const onChange = (ev: Parameters<typeof reducePhotoDraft>[1], owner?: PhotoOwner) => {
    cur = applyAddPhotoEvent(cur, owner, (p) => ({ ...p, photo: reducePhotoDraft(p.photo, ev) }));
  };
  const onError = (photoError: string, owner?: PhotoOwner) => { cur = applyAddPhotoEvent(cur, owner, (p) => ({ ...p, photoError })); };
  const onReading = (r: boolean, owner?: PhotoOwner) => {
    if (cur.open && matchesPhotoOwner({ id: cur.id, openId: cur.openId, photoSeq: cur.photoSeq }, owner)) reading = r;
  };
  const reopen = (id?: string) => { cur = id ? { ...freshAddKept(true), id } : freshAddKept(true); reading = false; };
  const remove = () => { const o = startPick(); onError('', o); onChange({ type: 'undo' }, o); };
  return { get: () => cur, isReading: () => reading, startPick, onChange, onError, onReading, reopen, remove };
};

const checkEditReopenRace = async () => {
  const rowA = rowOf('A', '题A'), rowB = rowOf('B', '题B');
  const h = makeEditHarness(rowA);
  const firstOpen = h.get()!.openId;
  const p1 = deferred<Photo>(), p2 = deferred<Photo>();
  const r1 = handlePickedFile(new File(['1'], '1.jpg'), h.startPick(), h.onChange, h.onError, h.onReading, () => p1.promise);
  h.reopen(rowB);
  h.reopen(rowA);
  expect(h.get()!.openId).not.toBe(firstOpen);
  const r2 = handlePickedFile(new File(['2'], '2.jpg'), h.startPick(), h.onChange, h.onError, h.onReading, () => p2.promise);
  p2.resolve(photoOf('NEW'));
  await r2;
  p1.resolve(photoOf('OLD'));
  await r1;
  expect(h.get()!.draft).toEqual({ kind: 'replace', photo: photoOf('NEW') });
  expect(h.get()!.photoError).toBe('');
};

const checkEditTwoPicks = async () => {
  const h = makeEditHarness(rowOf('A', '题A'));
  const p1 = deferred<Photo>(), p2 = deferred<Photo>();
  const r1 = handlePickedFile(new File(['1'], '1.jpg'), h.startPick(), h.onChange, h.onError, h.onReading, () => p1.promise);
  const r2 = handlePickedFile(new File(['2'], '2.jpg'), h.startPick(), h.onChange, h.onError, h.onReading, () => p2.promise);
  p1.reject(new Error('late boom'));
  await r1;
  expect([h.get()!.photoError, h.isReading()]).toEqual(['', true]);
  p2.resolve(photoOf('SECOND'));
  await r2;
  expect([h.get()!.draft, h.isReading()]).toEqual([{ kind: 'replace', photo: photoOf('SECOND') }, false]);
};

const checkEditRemoveRace = async () => {
  const h = makeEditHarness(rowOf('A', '题A'));
  const p3 = deferred<Photo>();
  const r3 = handlePickedFile(new File(['3'], '3.jpg'), h.startPick(), h.onChange, h.onError, h.onReading, () => p3.promise);
  h.remove();
  p3.resolve(photoOf('AFTER-REMOVE'));
  await r3;
  expect([h.get()!.draft, h.get()!.photoError]).toEqual([{ kind: 'remove' }, '']);
};

const checkAddRaces = async () => {
  const h = makeAddHarness();
  const sameId = h.get().id;
  const p1 = deferred<Photo>(), p2 = deferred<Photo>(), p3 = deferred<Photo>();
  const r1 = handlePickedFile(new File(['1'], '1.jpg'), h.startPick(), h.onChange, h.onError, h.onReading, () => p1.promise);
  h.reopen(sameId);
  const r2 = handlePickedFile(new File(['2'], '2.jpg'), h.startPick(), h.onChange, h.onError, h.onReading, () => p2.promise);
  p2.resolve(photoOf('ADD-NEW'));
  await r2;
  p1.reject(new Error('late add fail'));
  await r1;
  expect([h.get().photo, h.get().photoError]).toEqual([{ kind: 'replace', photo: photoOf('ADD-NEW') }, '']);

  const r3 = handlePickedFile(new File(['3'], '3.jpg'), h.startPick(), h.onChange, h.onError, h.onReading, () => p3.promise);
  h.remove();
  p3.resolve(photoOf('ADD-LATE'));
  await r3;
  expect([h.get().photo, h.get().photoError]).toEqual([{ kind: 'keep' }, '']);
};

const checkAddTwoPicks = async () => {
  const h = makeAddHarness();
  const p1 = deferred<Photo>(), p2 = deferred<Photo>();
  const r1 = handlePickedFile(new File(['1'], '1.jpg'), h.startPick(), h.onChange, h.onError, h.onReading, () => p1.promise);
  const r2 = handlePickedFile(new File(['2'], '2.jpg'), h.startPick(), h.onChange, h.onError, h.onReading, () => p2.promise);
  p2.resolve(photoOf('ADD-2'));
  await r2;
  p1.resolve(photoOf('ADD-1'));
  await r1;
  expect([h.get().photo, h.get().photoError]).toEqual([{ kind: 'replace', photo: photoOf('ADD-2') }, '']);
};

describe('F157.33 photo pick ownership', () => {
  it('ignores late photo reads and errors from older form openings, older picks, and picks before remove', { meta: { guards: ['R394.40'] } }, async () => {
    await checkEditReopenRace();
    await checkEditTwoPicks();
    await checkEditRemoveRace();
    await checkAddRaces();
    await checkAddTwoPicks();
  });
});
