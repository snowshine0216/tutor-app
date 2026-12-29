import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AttemptRow } from '../api';
import { AttemptPhotoField, handlePickedFile } from './AttemptPhotoField';
import { initialPhotoDraft } from './attempt-photo';
import { isReadingPhoto, setAddReading, setEditReading } from './draft-save';
import { freshAddKept, freshEditKept, type EditKeptState } from './draft-store';

const rowOf = (id: string): AttemptRow => ({
  id, ts: 1, day: '2026-12-29', source: 'homework', added: 'wrong', subject: 'math', skill: '口算',
  question: '1+2=?', student: '4', correct: '3', right: false, err: 'careless',
});

const checkAddReading = () => {
  let add = freshAddKept(true);
  expect(isReadingPhoto(add)).toBe(false);
  const o1 = { id: add.id, openId: add.openId, pickSeq: 1 };
  const o2 = { id: add.id, openId: add.openId, pickSeq: 2 };
  add = setAddReading({ ...add, photoSeq: 1 }, o1, true);
  expect(isReadingPhoto(add)).toBe(true);
  add = setAddReading({ ...add, photoSeq: 2 }, o2, true);
  add = setAddReading(add, o1, false);
  expect(isReadingPhoto(add)).toBe(true);
  add = setAddReading(add, o2, false);
  expect(isReadingPhoto(add)).toBe(false);
  setAddReading({ ...add, photoSeq: 3 }, { id: add.id, openId: add.openId, pickSeq: 3 }, true);
  expect(isReadingPhoto(freshAddKept(true))).toBe(false);
  expect(isReadingPhoto(setAddReading(freshAddKept(true), o1, true))).toBe(false);
};

const checkEditAndThrow = async () => {
  let edit: EditKeptState | null = freshEditKept(rowOf('e1'));
  expect(isReadingPhoto(edit)).toBe(false);
  const e1 = { id: edit.row.id, openId: edit.openId, pickSeq: 1 };
  edit = setEditReading({ ...edit, photoSeq: 1 }, e1, true);
  expect(isReadingPhoto(edit)).toBe(true);
  const reopened = freshEditKept(rowOf('e1'));
  expect(isReadingPhoto(reopened)).toBe(false);
  expect(isReadingPhoto(setEditReading(reopened, e1, false))).toBe(false);
  const events: string[] = [];
  await handlePickedFile(new File(['x'], 'bad.png'), e1, () => undefined, (m) => events.push(`err:${m}`), (r) => events.push(`read:${r}`), () => { throw new Error('sync boom'); });
  expect([events[0], events[1]]).toEqual(['read:true', 'read:false']);
  expect(events[2]).toContain('err:');
};

const checkReadingNotice = () => {
  const mk = (reading: boolean) => renderToStaticMarkup(createElement(AttemptPhotoField, {
    draft: initialPhotoDraft, error: '', disabled: reading, reading,
    onChange: () => undefined, onError: () => undefined, onReading: () => undefined,
  }));
  expect(mk(true)).toContain('正在读取图片…');
  expect(mk(false)).not.toContain('正在读取图片…');
};

describe('F157.34 kept reading state for AddQuestionForm and AttemptEditor', () => {
  it('stores readingPhotoSeq on kept forms so return stays locked, two picks end on last, and closing/replacing never locks next', { meta: { guards: ['R394.41'] } }, async () => {
    checkAddReading();
    await checkEditAndThrow();
    checkReadingNotice();
  });
});
