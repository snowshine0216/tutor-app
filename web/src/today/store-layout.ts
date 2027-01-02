import { compareSections, type TaskSection } from '@tutor/shared';
import { TaskRequestError, type Task, type Week } from './api';
import { defaultSectionApi, type SectionApi } from './sections-api';
import type { TodaySnapshot, WeekState } from './store-state';

export type SectionMutationResult = { ok: true; section?: TaskSection } | { ok: false; code?: string; message: string };
type Box = { snapshot: () => TodaySnapshot; publish: (patch: Partial<TodaySnapshot>) => void };
type Weeks = Readonly<Record<string, WeekState>>;
type Layout = { sectionId: string | null; manualOrder: number | null };
type PendingOrder = { seq: number; sectionId: string | null; orderedIds: readonly string[] };
type LayoutState = {
  confirmed: Map<string, Layout>;
  lastSeq: Map<string, number>;
  pending: PendingOrder[];
  seq: number;
  sectionsVersion: number;
};

const ORDER_ERROR = '排序没保存，请重试。';

const applyPendingOp = (list: Task[], op: PendingOrder, lastSeq: ReadonlyMap<string, number>): Task[] => {
  const fresh = new Set(op.orderedIds.filter((id) => op.seq > (lastSeq.get(id) ?? 0)));
  if (!fresh.size) return list;
  const pos = new Map(op.orderedIds.map((id, i) => [id, i]));
  return list.map((t) => (fresh.has(t.id) ? { ...t, sectionId: op.sectionId, manualOrder: pos.get(t.id)! } : t));
};

const mapTasks = (tasks: Task[], ls: LayoutState): Task[] => {
  const base: Task[] = tasks.map((t) => {
    const saved = ls.confirmed.get(t.id);
    return { ...t, sectionId: saved ? saved.sectionId : (t.sectionId ?? null), manualOrder: saved ? saved.manualOrder : (t.manualOrder ?? null) };
  });
  return ls.pending.reduce((list, op) => applyPendingOp(list, op, ls.lastSeq), base);
};

const recomputeWeeks = (weeks: Weeks, ls: LayoutState): Weeks =>
  Object.fromEntries(Object.entries(weeks).map(([key, view]) => [
    key,
    view.data ? { ...view, data: { ...view.data, days: view.data.days.map((row) => ({ ...row, tasks: mapTasks(row.tasks, ls) })) } } : view,
  ]));

const allTasksInWeeks = (weeks: Weeks): Task[] =>
  Object.values(weeks).flatMap((w) => w.data?.days.flatMap((d) => d.tasks) ?? []);

const clearSectionConfirmed = (confirmed: Map<string, Layout>, weeks: Weeks, sectionId: string) => {
  confirmed.forEach((v, id) => { if (v.sectionId === sectionId) confirmed.set(id, { sectionId: null, manualOrder: null }); });
  allTasksInWeeks(weeks).forEach((t) => {
    if (t.sectionId === sectionId) confirmed.set(t.id, { sectionId: null, manualOrder: null });
  });
};

const syncConfirmedFromWeek = (ls: LayoutState, data: Week): Week => {
  data.days.forEach((d) => d.tasks.forEach((t) => {
    ls.confirmed.set(t.id, { sectionId: t.sectionId ?? null, manualOrder: t.manualOrder ?? null });
  }));
  if (!ls.pending.length) return data;
  return { ...data, days: data.days.map((d) => ({ ...d, tasks: mapTasks(d.tasks, ls) })) };
};

const sectionErrorMessage = (error: unknown, fallback: string): { code?: string; message: string } => {
  if (!(error instanceof TaskRequestError)) return { message: fallback };
  if (error.code === 'duplicate_name') return { code: error.code, message: '已有同名分区。' };
  if (error.code === 'not_found') return { code: error.code, message: '这个分区已经不在了。' };
  if (error.code === 'bad_request') return { code: error.code, message: '分区名称不对（1 到 30 字，不能叫「待完成」或「已完成」）。' };
  return { code: error.code, message: fallback };
};

const upsertSection = (list: readonly TaskSection[] | undefined, next: TaskSection): TaskSection[] =>
  [...(list ?? []).filter((s) => s.id !== next.id), next].toSorted(compareSections);

const runCreate = async (box: Box, ls: LayoutState, api: SectionApi, name: string): Promise<SectionMutationResult> => {
  try {
    const section = await api.postSection(name);
    ls.sectionsVersion += 1;
    box.publish({ sections: upsertSection(box.snapshot().sections, section) });
    return { ok: true, section };
  } catch (err) { return { ok: false, ...sectionErrorMessage(err, '没加上，请再试一次。') }; }
};

const runRename = async (box: Box, ls: LayoutState, api: SectionApi, id: string, name: string): Promise<SectionMutationResult> => {
  try {
    const section = await api.patchSection(id, name);
    ls.sectionsVersion += 1;
    box.publish({ sections: upsertSection(box.snapshot().sections, section) });
    return { ok: true, section };
  } catch (err) { return { ok: false, ...sectionErrorMessage(err, '没改好，请再试一次。') }; }
};

const runDelete = async (box: Box, ls: LayoutState, api: SectionApi, id: string): Promise<SectionMutationResult> => {
  try {
    await api.deleteSection(id);
    ls.sectionsVersion += 1;
    const state = box.snapshot();
    clearSectionConfirmed(ls.confirmed, state.weeks, id);
    ls.pending = ls.pending.filter((op) => op.sectionId !== id);
    box.publish({ sections: (state.sections ?? []).filter((s) => s.id !== id), weeks: recomputeWeeks(state.weeks, ls) });
    return { ok: true };
  } catch (err) { return { ok: false, ...sectionErrorMessage(err, '没删掉，请再试一次。') }; }
};

const seedConfirmedFromWeeks = (confirmed: Map<string, Layout>, weeks: Weeks) => {
  allTasksInWeeks(weeks).forEach((t) => {
    if (!confirmed.has(t.id)) confirmed.set(t.id, { sectionId: t.sectionId ?? null, manualOrder: t.manualOrder ?? null });
  });
};

const applyReply = (ls: LayoutState, seq: number, sectionId: string | null, orderedIds: readonly string[]) => {
  orderedIds.forEach((id, idx) => {
    if (seq < (ls.lastSeq.get(id) ?? 0)) return;
    ls.lastSeq.set(id, seq);
    ls.confirmed.set(id, { sectionId, manualOrder: idx });
  });
};

const runReorder = async (
  box: Box, ls: LayoutState, api: SectionApi, sectionId: string | null, orderedIds: readonly string[], movedId?: string,
) => {
  const seq = (ls.seq += 1);
  seedConfirmedFromWeeks(ls.confirmed, box.snapshot().weeks);
  ls.pending = [...ls.pending, { seq, sectionId, orderedIds }];
  box.publish({ weeks: recomputeWeeks(box.snapshot().weeks, ls), orderError: undefined });
  try {
    const reply = await api.putTaskOrder(sectionId, orderedIds, movedId);
    applyReply(ls, seq, reply.sectionId, reply.orderedIds);
    ls.pending = ls.pending.filter((op) => op.seq !== seq);
    box.publish({ weeks: recomputeWeeks(box.snapshot().weeks, ls) });
  } catch {
    ls.pending = ls.pending.filter((op) => op.seq !== seq);
    box.publish({ weeks: recomputeWeeks(box.snapshot().weeks, ls), orderError: ORDER_ERROR });
  }
};

export const createSectionActions = (box: Box, api: SectionApi = defaultSectionApi) => {
  const ls: LayoutState = { confirmed: new Map(), lastSeq: new Map(), pending: [], seq: 0, sectionsVersion: 0 };
  return {
    layoutVersion: () => ls.sectionsVersion,
    applyLoadedWeek: (data: Week) => syncConfirmedFromWeek(ls, data),
    actions: {
      reorderTasks: (sectionId: string | null, orderedIds: readonly string[], movedId?: string) =>
        runReorder(box, ls, api, sectionId, orderedIds, movedId),
      clearOrderError: () => box.publish({ orderError: undefined }),
      createSection: (name: string) => runCreate(box, ls, api, name),
      renameSection: (id: string, name: string) => runRename(box, ls, api, id, name),
      deleteSection: (id: string) => runDelete(box, ls, api, id),
    },
  };
};
