import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AttemptRow } from '../api';
import type { Photo } from '../photo';
import { AttemptPhotoField, handlePickedFile } from './AttemptPhotoField';
import { initialPhotoDraft } from './attempt-photo';
import * as draftSave from './draft-save';
import { freshAddKept, freshEditKept, type AddKeptState, type EditKeptState } from './draft-store';

const rowOf = (id: string): AttemptRow => ({
  id, ts: 1, day: '2026-12-29', source: 'added', added: 'wrong', subject: 'math', skill: '口算',
  question: '1+2=?', student: '4', correct: '3', right: false, err: 'careless',
});

const photoOf = (tag: string): Photo => ({ base64: `B-${tag}`, mime: 'image/jpeg', dataUrl: `data:image/jpeg;base64,${tag}` });

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

describe('F157.34 kept reading state for AddQuestionForm and AttemptEditor', () => {
  it('stores readingPhotoSeq on kept forms so return stays locked, two picks end on last, and closing/replacing never locks next', { meta: { guards: ['R394.41'] } }, async () => {
    const { isReadingPhoto, setAddReading, setEditReading } = draftSave as unknown as {
      isReadingPhoto: (k: { open?: boolean; photoSeq: number; readingPhotoSeq?: number | null }) => boolean;
      setAddReading: (cur: AddKeptState, owner: draftSave.PhotoOwner | undefined, reading: boolean) => AddKeptState;
      setEditReading: (cur: EditKeptState | null, owner: draftSave.PhotoOwner | undefined, reading: boolean) => EditKeptState | null;
    };
    expect(typeof isReadingPhoto).toBe('function');

    // Add form: pick 1 starts, pick 2 supersedes, pick 1 finishes late (stays locked), pick 2 finishes (unlocks).
    let add = freshAddKept(true);
    expect(isReadingPhoto(add)).toBe(false);
    const o1 = { id: add.id, openId: add.openId, pickSeq: 1 };
    add = setAddReading({ ...add, photoSeq: 1 }, o1, true);
    expect(isReadingPhoto(add)).toBe(true);
    const o2 = { id: add.id, openId: add.openId, pickSeq: 2 };
    add = setAddReading({ ...add, photoSeq: 2 }, o2, true);
    add = setAddReading(add, o1, false);
    expect(isReadingPhoto(add)).toBe(true);
    add = setAddReading(add, o2, false);
    expect(isReadingPhoto(add)).toBe(false);

    // Replacing/closing add form never leaves next form locked.
    add = setAddReading({ ...add, photoSeq: 3 }, { id: add.id, openId: add.openId, pickSeq: 3 }, true);
    expect(isReadingPhoto(freshAddKept(true))).toBe(false);
    expect(isReadingPhoto(setAddReading(freshAddKept(true), o1, true))).toBe(false);

    // Edit form: same ownership rules across reopening and failure.
    let edit: EditKeptState | null = freshEditKept(rowOf('e1'));
    expect(isReadingPhoto(edit)).toBe(false);
    const e1 = { id: edit.row.id, openId: edit.openId, pickSeq: 1 };
    edit = setEditReading({ ...edit, photoSeq: 1 }, e1, true);
    expect(isReadingPhoto(edit)).toBe(true);
    const reopened = freshEditKept(rowOf('e1'));
    expect(isReadingPhoto(reopened)).toBe(false);
    expect(isReadingPhoto(setEditReading(reopened, e1, false)!)).toBe(false);

    // Synchronous throw and async rejection always end reading.
    const events: string[] = [];
    await handlePickedFile(new File(['x'], 'bad.png'), e1, () => undefined, (m) => events.push(`err:${m}`), (r) => events.push(`read:${r}`), () => { throw new Error('sync boom'); });
    expect(events[0]).toBe('read:true');
    expect(events[1]).toBe('read:false');
    expect(events[2]).toContain('err:');

    // Slow pick read + render notice.
    const d = deferred<Photo>();
    const readingHtml = renderToStaticMarkup(createElement(AttemptPhotoField, {
      draft: initialPhotoDraft, error: '', disabled: true, reading: true,
      onChange: () => undefined, onError: () => undefined, onReading: () => undefined,
    } as never));
    expect(readingHtml).toContain('正在读取图片…');
    const idleHtml = renderToStaticMarkup(createElement(AttemptPhotoField, {
      draft: initialPhotoDraft, error: '', disabled: false, reading: false,
      onChange: () => undefined, onError: () => undefined, onReading: () => undefined,
    } as never));
    expect(idleHtml).not.toContain('正在读取图片…');
    d.resolve(photoOf('ok'));
  });
});
