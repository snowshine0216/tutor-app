import { expect, vi } from 'vitest';
import { day, deferred, task } from './fixtures.test-helper';
import { buildRequest, formFor, type FormDraft } from './form';
import type { createTodayStore } from './store';
import { draftOf, mountHook, nextDay, resp } from './t162-forms.helper';

type HookRt = {
  idx: { s: number; r: number; e: number };
  cleanups: ((() => void) | undefined)[];
  clear: () => void;
  flush: () => void;
};

const editDraft = (title: string, d = day): FormDraft => ({ ...formFor(d, task), title });
const addDraft = (title: string, d = day): FormDraft => ({ ...draftOf(title), startDay: d });

export const seedFailedNotice = async (
  store: ReturnType<typeof createTodayStore>,
  rt: HookRt,
  fetchMock: ReturnType<typeof vi.fn>,
  isEdit: boolean,
  title: string,
) => {
  fetchMock.mockResolvedValueOnce(resp(false, 500));
  const view = mountHook(store, rt);
  const first = isEdit ? editDraft(title) : addDraft(title);
  view.render().open(day, isEdit ? task : undefined);
  const req = buildRequest(first, day, isEdit ? task : undefined).request!;
  await view.render().submit(req, false, first);
  view.render().leaveDay(nextDay);
  store.select(nextDay);
  view.unmount();
  const notice = store.snapshot().parentNotices?.[0];
  expect(notice).toMatchObject({ draft: { title } });
  return notice!;
};

export const startSlowResubmit = (
  store: ReturnType<typeof createTodayStore>,
  rt: HookRt,
  fetchMock: ReturnType<typeof vi.fn>,
  isEdit: boolean,
  notice: NonNullable<ReturnType<typeof store.snapshot>['parentNotices']>[number],
  title: string,
) => {
  const pending = deferred<Response>();
  fetchMock.mockReturnValueOnce(pending.promise);
  const view = mountHook(store, rt);
  view.render().openNotice(notice);
  const second = isEdit ? editDraft(title) : addDraft(title);
  view.render().reportDraft(second);
  const req = buildRequest(second, day, isEdit ? task : undefined).request!;
  const saving = view.render().submit(req, false, second);
  return { view, pending, saving };
};

export const reopenAndTypeC = (
  store: ReturnType<typeof createTodayStore>,
  rt: HookRt,
  isEdit: boolean,
  noticeKey: string,
  title: string,
) => {
  const back = mountHook(store, rt);
  const current = store.snapshot().parentNotices?.find((n) => n.key === noticeKey);
  if (current) back.render().openNotice(current);
  const reopened = Boolean(back.render().editor);
  if (reopened) {
    back.render().reportDraft(isEdit ? editDraft(title) : addDraft(title));
    back.render().leaveDay(nextDay);
    store.select(nextDay);
  }
  return { back, reopened };
};
