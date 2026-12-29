import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { AttemptRow } from '../api';
import { useKeptOrLocal } from '../keep';
import type { AddedInfo } from '../list/attempts';
import type { WorksheetDraft } from '../knowledge/worksheet-photos';
import { AddQuestionForm } from './AddQuestionForm';
import { AttemptEditor } from './AttemptEditor';
import { ADD_KEPT_KEY, EDIT_KEPT_KEY, freshAddKept, freshEditKept, type AddKeptState, type EditKeptState } from './draft-store';
import { editorAfterSave } from './editor-after-save';

export type DashboardFormsHandle = {
  openAdd: () => void;
  openEdit: (row: AttemptRow) => void;
  clearWorksheetDraft: () => void;
};

type Props = {
  refresh: () => void;
  show: (msg: string) => void;
  onAdded: (info: AddedInfo) => void;
  onEdited: () => void;
  clearHiddenAdded: () => void;
};

const restoreEl = (el: HTMLElement | null) => requestAnimationFrame(() => { if (el?.isConnected) el.focus(); });

const openAddAction = (f: ReturnType<typeof useFormsState>, clearHiddenAdded: () => void) => {
  const el = document.activeElement as HTMLElement | null;
  if (f.addKept.open) { f.pendingRef.current = null; f.setAddSignal((n) => n + 1); return; }
  f.openerRef.current = el;
  if (f.editKept) { f.pendingRef.current = () => { clearHiddenAdded(); f.setAddKept(freshAddKept(true)); }; f.setEditSignal((n) => n + 1); return; }
  clearHiddenAdded(); f.setAddKept(freshAddKept(true));
};

const openEditAction = (f: ReturnType<typeof useFormsState>, row: AttemptRow) => {
  const el = document.activeElement as HTMLElement | null;
  if (f.editKept?.row.id === row.id) { f.pendingRef.current = null; f.setEditSignal((n) => n + 1); return; }
  f.openerRef.current = el;
  f.pendingRef.current = (f.addKept.open || f.editKept) ? () => f.setEditKept(freshEditKept(row)) : null;
  if (f.addKept.open) f.setAddSignal((n) => n + 1);
  else if (f.editKept) f.setEditSignal((n) => n + 1);
  else f.setEditKept(freshEditKept(row));
};

const useFormsState = () => {
  const [addKept, setAddKept] = useKeptOrLocal<AddKeptState>(ADD_KEPT_KEY, freshAddKept(false));
  const [editKept, setEditKept] = useKeptOrLocal<EditKeptState | null>(EDIT_KEPT_KEY, null);
  const [, setWorksheetDraft] = useKeptOrLocal<WorksheetDraft | null>('worksheet.draft', null);
  const [addSignal, setAddSignal] = useState(0), [editSignal, setEditSignal] = useState(0);
  const openerRef = useRef<HTMLElement | null>(null), pendingRef = useRef<(() => void) | null>(null);
  return { addKept, setAddKept, editKept, setEditKept, setWorksheetDraft, addSignal, setAddSignal, editSignal, setEditSignal, openerRef, pendingRef };
};

export const DashboardForms = forwardRef<DashboardFormsHandle, Props>((props, ref) => {
  const f = useFormsState();
  const finish = (clear: () => void, opts?: { refresh?: boolean; message?: string }) => {
    clear();
    if (opts?.refresh) props.refresh();
    if (opts?.message !== undefined) props.show(opts.message);
    const next = f.pendingRef.current; f.pendingRef.current = null;
    if (next) next(); else restoreEl(f.openerRef.current);
  };
  useImperativeHandle(ref, () => ({ openAdd: () => openAddAction(f, props.clearHiddenAdded), openEdit: (row) => openEditAction(f, row), clearWorksheetDraft: () => f.setWorksheetDraft(null) }));
  useEffect(() => { if (!f.addKept.open && !f.editKept) f.pendingRef.current = null; }, [f.addKept.open, f.editKept]);
  const onContinue = () => { f.pendingRef.current = null; };
  const onEditSaved = () => { const id = f.editKept!.row.id; f.setEditKept((c) => (c && editorAfterSave(c.row, id) ? c : null)); f.pendingRef.current = null; restoreEl(f.openerRef.current); props.onEdited(); };
  return <>
    {f.addKept.open && <AddQuestionForm close={(opts) => finish(() => f.setAddKept(freshAddKept(false)), opts)} closeSignal={f.addSignal} onContinue={onContinue} saved={(info) => { f.setAddKept(freshAddKept(false)); f.pendingRef.current = null; restoreEl(f.openerRef.current); props.onAdded(info); }} />}
    {!f.addKept.open && f.editKept && <AttemptEditor key={f.editKept.row.id} row={f.editKept.row} initialDraft={f.editKept} onDraftChange={f.setEditKept} close={() => finish(() => f.setEditKept(null))} closeSignal={f.editSignal} onContinue={onContinue} refresh={props.refresh} saved={onEditSaved} />}
  </>;
});
