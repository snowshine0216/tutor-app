import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { AttemptRow } from '../api';
import type { Photo } from '../photo';
import { AttemptEditor } from './AttemptEditor';
import { saveAttemptWithPhoto, isTextChanged } from './attempt-photo';

const samplePhoto: Photo = { base64: 'NEWBASE64', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,NEWBASE64' };
const mathHelpRow: AttemptRow = {
  id: 'h1', ts: 1, day: '2026-12-25', source: 'homework', subject: 'math', skill: '加法',
  question: '3 + 4 =', student: '', correct: '', right: true, err: '',
  photo: { url: '/api/photos/old.jpg' },
};
const blankSkillRow: AttemptRow = {
  id: 's1', ts: 2, day: '2026-12-25', source: 'homework', subject: 'math', skill: '',
  question: '填一填', student: '2', correct: '3', right: false, err: 'wrong',
};

describe('attempt-photo unchanged text (item 2)', () => {
  it('PAGE: maths help row with blank answers skips PATCH when text is unchanged and closes on keep without requests', { meta: { guards: ['R320.73'] } }, async () => {
    const patchAttempt = vi.fn(async () => { throw new Error('calculator_conflict'); });
    const putPhoto = vi.fn(async () => undefined);
    const deletePhoto = vi.fn(async () => undefined);
    const deps = { patchAttempt, putPhoto, deletePhoto };
    expect(isTextChanged(mathHelpRow, { ...mathHelpRow })).toBe(false);
    expect(await saveAttemptWithPhoto(mathHelpRow.id, mathHelpRow, { kind: 'replace', photo: samplePhoto }, deps, mathHelpRow)).toEqual({ ok: true });
    expect(await saveAttemptWithPhoto(mathHelpRow.id, mathHelpRow, { kind: 'remove' }, deps, mathHelpRow)).toEqual({ ok: true });
    expect(await saveAttemptWithPhoto(mathHelpRow.id, mathHelpRow, { kind: 'keep' }, deps, mathHelpRow)).toEqual({ ok: true });
    expect(patchAttempt).not.toHaveBeenCalled();
    expect(putPhoto).toHaveBeenCalledTimes(1);
    expect(deletePhoto).toHaveBeenCalledTimes(1);
  });

const expectChangedPatchFailStops = async (edited: AttemptRow) => {
  const failPut = vi.fn(async () => undefined);
  const failOutcome = await saveAttemptWithPhoto(blankSkillRow.id, edited, { kind: 'replace', photo: samplePhoto }, {
    patchAttempt: async () => { throw new Error('calculator_conflict'); },
    putPhoto: failPut,
    deletePhoto: async () => undefined,
  }, blankSkillRow);
  expect(failOutcome).toEqual({ ok: false, stage: 'text', message: 'calculator_conflict' });
  expect(failPut).not.toHaveBeenCalled();
};

  it('PAGE: row with empty 知识点 skips PATCH when text is unchanged, and changed text keeps PATCH-first order', { meta: { guards: ['R320.74'] } }, async () => {
    const order: string[] = [];
    const deps = {
      patchAttempt: async () => { order.push('patch'); },
      putPhoto: async () => { order.push('put'); },
      deletePhoto: async () => { order.push('delete'); },
    };
    expect(await saveAttemptWithPhoto(blankSkillRow.id, blankSkillRow, { kind: 'replace', photo: samplePhoto }, deps, blankSkillRow)).toEqual({ ok: true });
    expect(order).toEqual(['put']);
    const edited = { ...blankSkillRow, skill: '加法' };
    expect(isTextChanged(blankSkillRow, edited)).toBe(true);
    expect(await saveAttemptWithPhoto(blankSkillRow.id, edited, { kind: 'replace', photo: samplePhoto }, deps, blankSkillRow)).toEqual({ ok: true });
    expect(order).toEqual(['put', 'patch', 'put']);
    await expectChangedPatchFailStops(edited);
  });

  it('PAGE: AttemptEditor omits required on empty initial 知识点 or question and keeps it when non-empty', { meta: { guards: ['R320.93'] } }, () => {
    const blankHtml = renderToStaticMarkup(<AttemptEditor row={blankSkillRow} close={() => undefined} saved={() => undefined} />);
    const normalHtml = renderToStaticMarkup(<AttemptEditor row={mathHelpRow} close={() => undefined} saved={() => undefined} />);
    const skillInput = (html: string) => html.match(/<label>知识点<textarea[^>]*>/)?.[0] ?? '';
    const qInput = (html: string) => html.match(/<label>题目<textarea[^>]*>/)?.[0] ?? '';
    expect(skillInput(blankHtml)).not.toContain('required=""');
    expect(qInput(blankHtml)).toContain('required=""');
    expect(skillInput(normalHtml)).toContain('required=""');
  });
});
