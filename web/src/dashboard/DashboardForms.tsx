import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { AttemptRow } from '../api';
import { keptValue, useKeptOrLocal, useOptionalKept, useOptionalKeepStore } from '../keep';
import type { AddedInfo } from '../list/attempts';
import { replaceRowInDraft } from '../knowledge/draft-rows';
import { removeIdsFromDraft, type WorksheetDraft } from '../knowledge/worksheet-photos';
import { AddQuestionForm } from './AddQuestionForm';
import { AttemptEditor, type EditStore } from './AttemptEditor';
import { ADD_KEPT_KEY, EDIT_KEPT_KEY, freshAddKept, freshEditKept, SAVED_EVENT_KEY, type AddKeptState, type DashboardSavedEvent, type EditKeptState } from './draft-store';
import { editorAfterSave } from './editor-after-save';

export type DashboardFormsHandle = {
  openAdd: () => void; openEdit: (row: AttemptRow) => void;
  clearWorksheetDraft: () => void; pruneWorksheetDraft: (ids: readonly string[]) => void;
};

type Props = { refresh: () => void; show: (msg: string) => void; onAdded: (info: AddedInfo) => void; onEdited: () => void; clearHiddenAdded: () => void };

const restoreEl = (el: HTMLElement | null) => requestAnimationFrame(() => { if (el?.isConnected) el.focus(); });

const updateDraftRow = (all: Readonly<Record<string, unknown>>, row?: AttemptRow) => {
  if (!row) return all;
  const ws = keptValue<WorksheetDraft | null>(all, 'worksheet.draft', null);
  if (!ws) return all;
  const nextWs = replaceRowInDraft(ws, row);
  return nextWs === ws ? all : { ...all, 'worksheet.draft': nextWs };
};

const makeEditStore = (store: ReturnType<typeof useOptionalKeepStore>): EditStore | undefined => (store ? {
  read: () => keptValue(store.read(), EDIT_KEPT_KEY, null),
  update: (fn) => store.update((all) => { const cur = keptValue(all, EDIT_KEPT_KEY, null); const next = fn(cur); return next === cur ? all : { ...all, [EDIT_KEPT_KEY]: next }; }),
  finishSave: (id, fn, savedRow) => store.update((all) => {
    const cur = keptValue(all, EDIT_KEPT_KEY, null);
    const res = fn(cur);
    if (res.next === cur && !res.closed) return all;
    const base = { ...all, [EDIT_KEPT_KEY]: res.next };
    return res.closed ? { ...updateDraftRow(base, savedRow), [SAVED_EVENT_KEY]: { kind: 'edit', id, ...(savedRow ? { row: savedRow } : {}) } } : base;
  }),
} : undefined);

const isAddBusy = (a: AddKeptState) => a.open && (a.saving || a.checking);

const openAddAction = (f: ReturnType<typeof useFormsState>, clearHiddenAdded: () => void, clearStatus: () => void) => {
  if (isAddBusy(f.addKept) || f.editKept?.saving) return;
  const el = document.activeElement as HTMLElement | null;
  if (f.addKept.open) { f.pendingRef.current = null; f.setAddSignal((n) => n + 1); return; }
  f.openerRef.current = el;
  if (f.editKept) { f.pendingRef.current = () => { clearHiddenAdded(); clearStatus(); f.setAddKept(freshAddKept(true)); }; f.setEditSignal((n) => n + 1); return; }
  clearHiddenAdded(); clearStatus(); f.setAddKept(freshAddKept(true));
};

const openEditAction = (f: ReturnType<typeof useFormsState>, row: AttemptRow, clearStatus: () => void) => {
  if (isAddBusy(f.addKept) || f.editKept?.saving) return;
  const el = document.activeElement as HTMLElement | null;
  if (f.editKept?.row.id === row.id) { f.pendingRef.current = null; f.setEditSignal((n) => n + 1); return; }
  f.openerRef.current = el;
  f.pendingRef.current = (f.addKept.open || f.editKept) ? () => { clearStatus(); f.setEditKept(freshEditKept(row)); } : null;
  if (f.addKept.open) f.setAddSignal((n) => n + 1);
  else if (f.editKept) f.setEditSignal((n) => n + 1);
  else { clearStatus(); f.setEditKept(freshEditKept(row)); }
};

const useFormsState = () => {
  const store = useOptionalKeepStore();
  const [addKept, setAddKept] = useKeptOrLocal<AddKeptState>(ADD_KEPT_KEY, freshAddKept(false));
  const [editKept, setEditKept] = useKeptOrLocal<EditKeptState | null>(EDIT_KEPT_KEY, null);
  const [, setWorksheetDraft] = useKeptOrLocal<WorksheetDraft | null>('worksheet.draft', null);
  const [addSignal, setAddSignal] = useState(0), [editSignal, setEditSignal] = useState(0);
  const openerRef = useRef<HTMLElement | null>(null), pendingRef = useRef<(() => void) | null>(null);
  const editStore = useMemo(() => makeEditStore(store), [store]);
  return { store, addKept, setAddKept, editKept, setEditKept, editStore, setWorksheetDraft, addSignal, setAddSignal, editSignal, setEditSignal, openerRef, pendingRef };
};

const useSavedEvent = (f: ReturnType<typeof useFormsState>, props: Props) => {
  const savedEvent = useOptionalKept<DashboardSavedEvent | null>(SAVED_EVENT_KEY, null);
  useEffect(() => {
    if (!savedEvent || !f.store) return;
    f.store.update((all) => ({ ...all, [SAVED_EVENT_KEY]: null }));
    f.pendingRef.current = null;
    restoreEl(f.openerRef.current);
    if (savedEvent.kind === 'add') props.onAdded(savedEvent.info);
    else if (savedEvent.kind === 'edit') props.onEdited();
    else { if (savedEvent.refresh) props.refresh(); props.show(savedEvent.message); }
  }, [savedEvent]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!f.addKept.open && !f.editKept) f.pendingRef.current = null; }, [f.addKept.open, f.editKept]);
};

const makeHandle = (f: ReturnType<typeof useFormsState>, clearHiddenAdded: () => void, clearStatus: () => void): DashboardFormsHandle => ({
  openAdd: () => openAddAction(f, clearHiddenAdded, clearStatus),
  openEdit: (row) => openEditAction(f, row, clearStatus),
  clearWorksheetDraft: () => f.setWorksheetDraft(null),
  pruneWorksheetDraft: (ids) => { if (ids.length) f.setWorksheetDraft((cur) => (cur ? removeIdsFromDraft(cur, new Set(ids)) : cur)); },
});

const syncDraftRow = (f: ReturnType<typeof useFormsState>, row?: AttemptRow) => {
  if (row) f.setWorksheetDraft((cur) => (cur ? replaceRowInDraft(cur, row) : cur));
};

export const DashboardForms = forwardRef<DashboardFormsHandle, Props>((props, ref) => {
  const f = useFormsState();
  useSavedEvent(f, props);
  useImperativeHandle(ref, () => makeHandle(f, props.clearHiddenAdded, () => props.show('')));
  const finish = (clear: () => void, opts?: { refresh?: boolean; message?: string }) => {
    clear(); if (opts?.refresh) props.refresh(); if (opts?.message !== undefined) props.show(opts.message);
    const next = f.pendingRef.current; f.pendingRef.current = null;
    if (next) next(); else restoreEl(f.openerRef.current);
  };
  const onContinue = () => { f.pendingRef.current = null; };
  const onEditSaved = (id: string, row?: AttemptRow) => { syncDraftRow(f, row); f.editStore?.update((c) => (c && editorAfterSave(c.row, id) ? c : null)); f.pendingRef.current = null; restoreEl(f.openerRef.current); props.onEdited(); };
  const onEditClose = (savedText?: AttemptRow) => finish(() => { syncDraftRow(f, savedText); f.setEditKept(null); });
  return <>
    {f.addKept.open && <AddQuestionForm close={(opts) => finish(() => f.setAddKept(freshAddKept(false)), opts)} closeSignal={f.addSignal} onContinue={onContinue} saved={(info) => { f.setAddKept(freshAddKept(false)); f.pendingRef.current = null; restoreEl(f.openerRef.current); props.onAdded(info); }} />}
    {!f.addKept.open && f.editKept && <AttemptEditor key={`${f.editKept.row.id}:${f.editKept.openId}`} row={f.editKept.row} editKept={f.editKept} editStore={f.editStore} close={onEditClose} closeSignal={f.editSignal} onContinue={onContinue} refresh={props.refresh} saved={(savedRow) => onEditSaved(f.editKept!.row.id, savedRow)} />}
  </>;
});
