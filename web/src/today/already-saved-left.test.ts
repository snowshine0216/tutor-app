import { expect, it, vi } from 'vitest';
import { day, deferred, task } from './fixtures.test-helper';
import { buildRequest, formFor, type FormDraft } from './form';
import { DAY_ALREADY_SAVED_MSG, DayAlreadySavedError, EDIT_ALREADY_SAVED_MSG, OnwardAlreadySavedError } from './parent-idempotency';
import { submitParentSave, type ParentSaveAccess } from './parent-submit';
import type { createTodayStore } from './store';
import { makeAccess, makeStore, nextDay } from './t162-forms.helper';

type Store = ReturnType<typeof createTodayStore>;
type Leave = (access: ParentSaveAccess, store: Store) => void;
const typed: FormDraft = { ...formFor(day, task), title: '第二次改的字' };
const request = buildRequest(typed, day, task).request!;
const closeForm: Leave = (access) => { access.revision.current += 1; };
const otherDay: Leave = (_access, store) => store.show(nextDay);
const stay: Leave = () => undefined;

const refuse = async (error: Error, leave: Leave, extra: Partial<Parameters<typeof submitParentSave>[1]> = {}) => {
  const store = makeStore(); store.show(day);
  const { access, feedback } = makeAccess(store);
  const answer = deferred<{ id?: string }>();
  const run = submitParentSave(access, { key: 'k', day, request, deleting: false, draft: typed, task, ...extra }, () => answer.promise);
  leave(access, store); answer.reject(error); await run;
  return { notices: store.snapshot().parentNotices ?? [], feedback };
};
const kept = expect.objectContaining({ key: 'k', day, title: '第二次改的字', draft: typed, missing: false, blocked: false });

it('keeps the typed form as a notice when an already-stored answer arrives after the parent left it', { meta: { guards: ['R397.26'] } }, async () => {
  for (const error of [new OnwardAlreadySavedError(), new OnwardAlreadySavedError(EDIT_ALREADY_SAVED_MSG), new DayAlreadySavedError()]) {
    for (const leave of [closeForm, otherDay]) expect((await refuse(error, leave)).notices, error.message).toEqual([kept]);
  }
});

it('says it in the form, without a second notice, while the parent stays', async () => {
  const seen = await refuse(new DayAlreadySavedError(), stay);
  expect(seen.notices).toEqual([]);
  expect(seen.feedback.at(-1)).toEqual({ text: DAY_ALREADY_SAVED_MSG, error: true });
});

it('keeps the notice of a form that was opened from one', async () => {
  expect((await refuse(new DayAlreadySavedError(), stay, { fromNotice: true })).notices).toEqual([kept]);
});

it('refreshes the week after an already-saved refusal', { meta: { guards: ['R397.43'] } }, async () => {
  for (const error of [new OnwardAlreadySavedError(), new OnwardAlreadySavedError(EDIT_ALREADY_SAVED_MSG)]) {
    const store = makeStore(); store.show(day);
    const refresh = vi.spyOn(store, 'refresh');
    const { access } = makeAccess(store);
    await submitParentSave(access, { key: 'k', day, request, deleting: false, draft: typed, task }, () => Promise.reject(error));
    expect(refresh, error.message).toHaveBeenCalledTimes(1);
    expect(refresh, error.message).toHaveBeenCalledWith();
  }
});
