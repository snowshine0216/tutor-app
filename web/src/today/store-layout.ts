import { applyOrderToTasks, compareSections, type TaskSection } from '@tutor/shared';
import { TaskRequestError, type Task } from './api';
import { defaultSectionApi, type SectionApi } from './sections-api';
import type { TodaySnapshot, WeekState } from './store-state';

export type SectionMutationResult = { ok: true; section?: TaskSection } | { ok: false; code?: string; message: string };
type Box = { snapshot: () => TodaySnapshot; publish: (patch: Partial<TodaySnapshot>) => void };
type Weeks = Readonly<Record<string, WeekState>>;

const ORDER_ERROR = '排序没保存，请重试。';

const mapAllWeeks = (weeks: Weeks, fn: (tasks: Task[]) => Task[]): Weeks =>
  Object.fromEntries(Object.entries(weeks).map(([key, view]) => [
    key,
    view.data ? { ...view, data: { ...view.data, days: view.data.days.map((row) => ({ ...row, tasks: fn(row.tasks) })) } } : view,
  ]));

const applyOrderToWeeks = (weeks: Weeks, sectionId: string | null, orderedIds: readonly string[]): Weeks =>
  mapAllWeeks(weeks, (tasks) => {
    const normalized = tasks.map((t) => ({ ...t, sectionId: t.sectionId ?? null, manualOrder: t.manualOrder ?? null }));
    return applyOrderToTasks(normalized, sectionId, orderedIds);
  });

const clearSectionInWeeks = (weeks: Weeks, sectionId: string): Weeks =>
  mapAllWeeks(weeks, (tasks) =>
    tasks.map((t) => (t.sectionId === sectionId ? { ...t, sectionId: null, manualOrder: null } : t)));

const sectionErrorMessage = (error: unknown, fallback: string): { code?: string; message: string } => {
  if (!(error instanceof TaskRequestError)) return { message: fallback };
  if (error.code === 'duplicate_name') return { code: error.code, message: '已有同名分区。' };
  if (error.code === 'not_found') return { code: error.code, message: '这个分区已经不在了。' };
  if (error.code === 'bad_request') return { code: error.code, message: '分区名称不对（1 到 30 字，不能叫「待完成」或「已完成」）。' };
  return { code: error.code, message: fallback };
};

const upsertSection = (list: readonly TaskSection[] | undefined, next: TaskSection): TaskSection[] =>
  [...(list ?? []).filter((s) => s.id !== next.id), next].toSorted(compareSections);

const runCreate = async (box: Box, api: SectionApi, name: string): Promise<SectionMutationResult> => {
  try {
    const section = await api.postSection(name);
    box.publish({ sections: upsertSection(box.snapshot().sections, section) });
    return { ok: true, section };
  } catch (err) { return { ok: false, ...sectionErrorMessage(err, '没加上，请再试一次。') }; }
};

const runRename = async (box: Box, api: SectionApi, id: string, name: string): Promise<SectionMutationResult> => {
  try {
    const section = await api.patchSection(id, name);
    box.publish({ sections: upsertSection(box.snapshot().sections, section) });
    return { ok: true, section };
  } catch (err) { return { ok: false, ...sectionErrorMessage(err, '没改好，请再试一次。') }; }
};

const runDelete = async (box: Box, api: SectionApi, id: string): Promise<SectionMutationResult> => {
  try {
    await api.deleteSection(id);
    const state = box.snapshot();
    box.publish({ sections: (state.sections ?? []).filter((s) => s.id !== id), weeks: clearSectionInWeeks(state.weeks, id) });
    return { ok: true };
  } catch (err) { return { ok: false, ...sectionErrorMessage(err, '没删掉，请再试一次。') }; }
};

export const createSectionActions = (box: Box, api: SectionApi = defaultSectionApi) => {
  const seq = { value: 0 };
  const reorderTasks = async (sectionId: string | null, orderedIds: readonly string[], movedId?: string) => {
    const current = (seq.value += 1);
    const prevWeeks = box.snapshot().weeks;
    box.publish({ weeks: applyOrderToWeeks(prevWeeks, sectionId, orderedIds), orderError: undefined });
    try { await api.putTaskOrder(sectionId, orderedIds, movedId); }
    catch {
      if (seq.value === current) box.publish({ weeks: prevWeeks, orderError: ORDER_ERROR });
    }
  };
  return {
    reorderTasks,
    clearOrderError: () => box.publish({ orderError: undefined }),
    createSection: (name: string) => runCreate(box, api, name),
    renameSection: (id: string, name: string) => runRename(box, api, id, name),
    deleteSection: (id: string) => runDelete(box, api, id),
  };
};
