import { describe, expect, it, vi } from 'vitest';
import { ApiError, type AttemptRow } from '../api';
import { cancelAfterLostAnswer, initialAddDraft, saveAddedQuestion, type AddDeps } from './add-question';
import { focusFieldOrFirst } from './DirtyConfirm';
import { applyAddSaveResult, applyEditSaveResult } from './draft-save';
import { ADD_KEPT_KEY, EDIT_KEPT_KEY, freshAddKept, freshEditKept, hasUnsavedDashboardDraft } from './draft-store';
import { nextTopicPageState, topicPageNumber } from './TopicTagPicker';

const rowOf = (over: Partial<AttemptRow>): AttemptRow => ({
  id: 'a1', ts: 1, day: '2026-12-29', source: 'practice', subject: 'math', skill: '口算',
  question: '1+1=', student: '3', correct: '2', right: false, err: 'careless', ...over,
});

const checkAddLateAnswers = () => {
  const cleanAdd = freshAddKept(true);
  const dirtyAdd = { ...cleanAdd, saving: true, draft: { ...cleanAdd.draft, question: '第一版' } };
  expect([cleanAdd.saving, hasUnsavedDashboardDraft({}), hasUnsavedDashboardDraft({ [ADD_KEPT_KEY]: dirtyAdd }), hasUnsavedDashboardDraft({ [ADD_KEPT_KEY]: { ...dirtyAdd, open: false } })])
    .toEqual([false, false, true, false]);
  const otherId = { ...dirtyAdd, id: 'other-id', draft: { ...dirtyAdd.draft, question: '别的题' } };
  expect(applyAddSaveResult(otherId, dirtyAdd, { ok: true, id: dirtyAdd.id, skill: '口算' })).toEqual({ next: otherId, closed: false });
  const newerAdd = { ...dirtyAdd, draft: { ...dirtyAdd.draft, question: '第二版' } };
  expect(applyAddSaveResult(newerAdd, dirtyAdd, { ok: true, id: dirtyAdd.id, skill: '口算' }))
    .toMatchObject({ closed: false, next: { open: true, saving: false, serverExists: true, questionSaved: false, draft: { question: '第二版' } } });
  expect(applyAddSaveResult(dirtyAdd, dirtyAdd, { ok: false, stage: 'text', message: '失败', questionSaved: false, answerLost: true, serverExists: null }))
    .toMatchObject({ closed: false, next: { saving: false, answerLost: true, serverExists: null } });
  expect(applyAddSaveResult(dirtyAdd, dirtyAdd, { ok: true, id: dirtyAdd.id, skill: '口算' })).toMatchObject({ closed: true, next: { open: false, saving: false } });
};

const checkEditLateAnswers = () => {
  const row = rowOf({ id: 'e1', question: '原题' });
  const cleanEdit = freshEditKept(row);
  const dirtyEdit = { ...cleanEdit, saving: true, value: { ...row, question: '改一' } };
  expect([cleanEdit.saving, hasUnsavedDashboardDraft({ [EDIT_KEPT_KEY]: dirtyEdit }), hasUnsavedDashboardDraft({ [EDIT_KEPT_KEY]: cleanEdit })]).toEqual([false, true, false]);
  const otherEdit = freshEditKept(rowOf({ id: 'e2', question: '另一题' }));
  expect(applyEditSaveResult(otherEdit, dirtyEdit, { ok: true })).toEqual({ next: otherEdit, closed: false });
  const newerEdit = { ...dirtyEdit, value: { ...row, question: '改二' } };
  expect(applyEditSaveResult(newerEdit, dirtyEdit, { ok: true }))
    .toMatchObject({ closed: false, next: { saving: false, value: { question: '改二' }, lastSaved: { question: '改一' } } });
  expect(applyEditSaveResult(dirtyEdit, dirtyEdit, { ok: false, stage: 'text', message: '失败' }).next).toMatchObject({ saving: false, error: '失败' });
  expect(applyEditSaveResult(dirtyEdit, dirtyEdit, { ok: true })).toEqual({ next: null, closed: true });
};

const checkUnknownAnswers = async () => {
  const draft = { ...initialAddDraft('2026-12-29'), question: '第二版' };
  const mkDeps = (postErr: unknown): AddDeps => ({
    postAdded: vi.fn(async () => { throw postErr; }), putPhoto: vi.fn(async () => undefined),
    getAttempt: vi.fn(async () => rowOf({ id: 'u1', added: 'wrong', question: '第一版' })),
    patchAttempt: vi.fn(async () => { throw new ApiError(400, { code: 'calculator_conflict', message: '计算器不一致' }); }),
  });
  for (const err of [new ApiError(502, { message: 'Bad Gateway' }), new ApiError(500, {}), new SyntaxError('Unexpected end of JSON'), new TypeError('Failed to fetch')]) {
    expect(await saveAddedQuestion('u1', draft, { kind: 'keep' }, false, mkDeps(err))).toMatchObject({ ok: false, stage: 'text', answerLost: true, serverExists: null });
  }
  expect(await saveAddedQuestion('u2', draft, { kind: 'keep' }, false, mkDeps(new ApiError(400, { code: 'bad_request' })))).toMatchObject({ ok: false, stage: 'text', answerLost: false });
  expect(await saveAddedQuestion('u1', draft, { kind: 'keep' }, false, mkDeps(new ApiError(502, {})), '未分类', { answerLost: true, serverExists: null }))
    .toMatchObject({ ok: false, stage: 'text', answerLost: true, serverExists: true });
};

const checkCancelMessages = async () => {
  const draft = { ...initialAddDraft('2026-12-29'), question: '第二版' };
  expect(await cancelAfterLostAnswer('u1', async () => rowOf({ question: '第一版' }), draft))
    .toEqual({ stored: true, message: '这道题已保存的是旧内容：「第一版」，你后来改的「第二版」没有保存。' });
  expect(await cancelAfterLostAnswer('u1', async () => rowOf({ question: '第二版', correct: '9' }), draft))
    .toEqual({ stored: true, message: '这道题已经保存了：「第二版」，但后来改的内容没有保存。' });
  expect(await cancelAfterLostAnswer('u1', async () => rowOf({ question: '第一版' }))).toEqual({ stored: true, message: '这道题已经保存了：「第一版」。' });
};

describe('T157 second repair round unit tests', () => {
  it('tracks unsaved kept drafts globally and prevents late save answers from closing or overwriting newer forms', { meta: { guards: ['R394.32'] } }, () => {
    checkAddLateAnswers();
    checkEditLateAnswers();
  });
  it('treats 5xx and broken replies as unknown answers and keeps answerLost after a refused retry', { meta: { guards: ['R394.33'] } }, async () => {
    await checkUnknownAnswers();
    await checkCancelMessages();
  });
  it('resets topic picker page state to 1 on every subject change including back to an earlier subject', { meta: { guards: ['R394.34'] } }, () => {
    const mathP2 = { subject: 'math' as const, number: 2 };
    const afterEnglish = nextTopicPageState(mathP2, 'english');
    const backToMath = nextTopicPageState(afterEnglish, 'math');
    expect([afterEnglish, backToMath, topicPageNumber(backToMath, 'math'), nextTopicPageState(mathP2, 'math') === mathP2])
      .toEqual([{ subject: 'english', number: 1 }, { subject: 'math', number: 1 }, 1, true]);
  });
  it('restores focus to the previously focused field when continuing edit, otherwise the first field', { meta: { guards: ['R394.35'] } }, () => {
    const prevField = { disabled: false, focus: vi.fn() } as unknown as HTMLElement;
    const firstField = { focus: vi.fn() } as unknown as HTMLElement;
    const root = { contains: (el: HTMLElement) => el === prevField, querySelector: vi.fn(() => firstField) } as unknown as HTMLElement;
    focusFieldOrFirst(root, prevField);
    expect([prevField.focus, firstField.focus].map((f) => (f as ReturnType<typeof vi.fn>).mock.calls.length)).toEqual([1, 0]);
    const disabledField = { disabled: true, focus: vi.fn() } as unknown as HTMLElement;
    const root2 = { contains: () => true, querySelector: vi.fn(() => firstField) } as unknown as HTMLElement;
    focusFieldOrFirst(root2, disabledField);
    focusFieldOrFirst(root2, null);
    expect([disabledField.focus, firstField.focus].map((f) => (f as ReturnType<typeof vi.fn>).mock.calls.length)).toEqual([0, 2]);
  });
});
