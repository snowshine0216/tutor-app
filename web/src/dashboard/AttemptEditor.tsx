import { useEffect, useRef, useState, type FormEvent } from 'react';
import { call, deleteAttemptPhoto, post, putAttemptPhoto, type AddedKind, type AttemptRow } from '../api';
import { friendlyError, isDefinitelyNotStored } from './attempt-api';
import { cancelAction, initialPhotoDraft, isTextChanged, reducePhotoDraft, saveAttemptWithPhoto, type PhotoDraft, type TextPatchState } from './attempt-photo';
import { DayField, ErrorTypeField, KindButtons, RightSelectField, SubjectField, TextAreaField } from './AttemptFields';
import { AttemptPhotoField } from './AttemptPhotoField';
import { DirtyConfirm, useFocusFirst, useLastFieldFocus } from './DirtyConfirm';
import { applyEditPhotoEvent, applyEditSaveResult, isReadingPhoto, setEditReading, type PhotoOwner } from './draft-save';
import { freshEditKept, isEditKeptDirty, type EditKeptState } from './draft-store';
import './management.css';

export const deleteAttempts = (ids: string[]) => post<{ deleted: number }>('/api/attempts/delete', { ids });

export type EditStore = {
  read: () => EditKeptState | null;
  update: (fn: (cur: EditKeptState | null) => EditKeptState | null) => void;
  finishSave: (id: string, fn: (cur: EditKeptState | null) => { next: EditKeptState | null; closed: boolean }, savedRow?: AttemptRow) => void;
};

const withSavedPhoto = (row: AttemptRow, draft: PhotoDraft, uploaded?: { url: string }): AttemptRow => {
  if (draft.kind === 'replace' && uploaded) return { ...row, photo: uploaded };
  if (draft.kind === 'remove') { const { photo: _p, ...rest } = row; return rest; }
  return row;
};

const submitAttempt = async (initial: AttemptRow, value: AttemptRow, draft: PhotoDraft, forcePatch = false) => {
  let uploaded: { url: string } | undefined;
  let patchState: TextPatchState | undefined;
  try {
    const outcome = await saveAttemptWithPhoto(initial.id, value, draft, {
      patchAttempt: (rowId, body) => call(`/api/attempts/${encodeURIComponent(rowId)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
      putPhoto: async (rowId, image) => { const res = await putAttemptPhoto(rowId, image); uploaded = res?.photo; return res; },
      deletePhoto: deleteAttemptPhoto,
    }, initial, forcePatch, (s) => { patchState = s; });
    return { outcome, patchState, savedRow: outcome.ok ? withSavedPhoto(value, draft, uploaded) : undefined };
  } catch (err) {
    return { outcome: { ok: false as const, stage: 'text' as const, message: friendlyError(err, '保存失败，请重试。') }, patchState: { textPatched: false, textUnknown: !isDefinitelyNotStored(err) }, savedRow: undefined };
  }
};

const changeKind = (value: AttemptRow, kind: AddedKind): AttemptRow => ({
  ...value, added: kind, right: kind === 'right', err: kind === 'wrong' ? value.err : '',
});

const EditorFields = ({ initial, value, disabled, onChange }: { initial: AttemptRow; value: AttemptRow; disabled: boolean; onChange: (v: AttemptRow) => void }) => {
  const isOwn = value.added !== undefined;
  return <>
    {isOwn && value.added && <KindButtons value={value.added} disabled={disabled} onChange={(kind) => onChange(changeKind(value, kind))} />}
    <SubjectField value={value.subject} disabled={disabled} onChange={(subject) => onChange({ ...value, subject })} />
    <DayField label="答题日期" value={value.day} disabled={disabled} onChange={(day) => onChange({ ...value, day })} />
    <TextAreaField label="知识点" max={80} required={initial.skill.trim() !== ''} value={value.skill} disabled={disabled} onChange={(skill) => onChange({ ...value, skill })} />
    <TextAreaField label="题目" max={600} rows={3} required={initial.question.trim() !== ''} value={value.question} disabled={disabled} onChange={(question) => onChange({ ...value, question })} />
    {value.added !== 'saved' && <TextAreaField label="孩子的答案" max={200} value={value.student} disabled={disabled} onChange={(student) => onChange({ ...value, student })} />}
    <TextAreaField label="正确答案" max={200} value={value.correct} disabled={disabled} onChange={(correct) => onChange({ ...value, correct })} />
    {!isOwn && <RightSelectField value={value.right} disabled={disabled} onChange={(right) => onChange({ ...value, right })} />}
    {(!isOwn || value.added === 'wrong') && <ErrorTypeField value={value.err} disabled={disabled} onChange={(err) => onChange({ ...value, err })} />}
  </>;
};

const useCloseSignal = (closeSignal: number, requestClose: () => void) => {
  const seen = useRef(closeSignal);
  useEffect(() => {
    if (closeSignal !== seen.current) { seen.current = closeSignal; requestClose(); }
  }, [closeSignal]); // eslint-disable-line react-hooks/exhaustive-deps
};

const useLocalEdit = (row: AttemptRow, initialDraft?: EditKeptState) => {
  const [local, setLocal] = useState<EditKeptState>(() => initialDraft ?? freshEditKept(row));
  const [confirmClose, setConfirmClose] = useState(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  return { local, setLocal, confirmClose, setConfirmClose, mounted };
};

const useEditAccess = (row: AttemptRow, editKept: EditKeptState | undefined, editStore: EditStore | undefined, local: EditKeptState, setLocal: React.Dispatch<React.SetStateAction<EditKeptState>>) => {
  const localRef = useRef(local); localRef.current = local;
  const state = editStore && editKept ? editKept : local, read = () => (editStore ? editStore.read() : localRef.current);
  const patch = (fn: (cur: EditKeptState) => EditKeptState) => {
    if (editStore) editStore.update((cur) => (cur && cur.row.id === row.id ? fn(cur) : cur));
    else { const next = fn(localRef.current); localRef.current = next; setLocal(next); }
  };
  const applySave = (sub: EditKeptState, { outcome, patchState, savedRow }: Awaited<ReturnType<typeof submitAttempt>>) => {
    if (editStore) {
      if (outcome.ok) editStore.finishSave(sub.row.id, (cur) => applyEditSaveResult(cur, sub, outcome, patchState), savedRow);
      else editStore.update((cur) => applyEditSaveResult(cur, sub, outcome, patchState).next);
      return false;
    }
    let closed = false;
    setLocal((cur) => { const res = applyEditSaveResult(cur, sub, outcome, patchState); closed = res.closed; return res.next ?? cur; });
    return closed;
  };
  return { state, read, patch, applySave };
};

const useAttemptEditor = (row: AttemptRow, close: (savedText?: AttemptRow) => void, saved: (savedRow?: AttemptRow) => void, refresh?: () => void, editKept?: EditKeptState, editStore?: EditStore) => {
  const loc = useLocalEdit(row, editKept), acc = useEditAccess(row, editKept, editStore, loc.local, loc.setLocal);
  const dirty = isEditKeptDirty(acc.state), textDirty = isTextChanged(acc.state.lastSaved, acc.state.value);
  const finishClose = () => { loc.setConfirmClose(false); close(acc.state.textSaved ? acc.state.lastSaved : undefined); if (cancelAction(Boolean(acc.state.textSaved || acc.state.textUnknown)).refresh) refresh?.(); };
  const requestClose = () => { if (acc.state.saving) return; if (acc.state.textUnknown || textDirty || (!acc.state.textSaved && acc.state.draft.kind !== 'keep')) loc.setConfirmClose(true); else finishClose(); };
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const sub = acc.read();
    if (!sub || sub.saving || isReadingPhoto(sub)) return;
    if (!isEditKeptDirty(sub)) { finishClose(); return; }
    loc.setConfirmClose(false);
    acc.patch((cur) => ({ ...cur, saving: true, error: '' }));
    const result = await submitAttempt(sub.lastSaved, sub.value, sub.draft, sub.textUnknown);
    if (acc.applySave(sub, result) && result.outcome.ok) saved(result.savedRow);
  };
  const reading = isReadingPhoto(acc.state);
  return { ...loc, ...acc, dirty, reading, locked: acc.state.saving || reading, finishClose, requestClose, onSubmit };
};

type EditorProps = {
  row: AttemptRow; close: (savedText?: AttemptRow) => void; saved: (savedRow?: AttemptRow) => void; refresh?: () => void;
  closeSignal?: number; onContinue?: () => void; editKept?: EditKeptState; editStore?: EditStore;
};

const EditorFooter = ({ ed, onContinue }: { ed: ReturnType<typeof useAttemptEditor>; onContinue: () => void }) => <>
  {ed.confirmClose && <DirtyConfirm onContinue={onContinue} onDiscard={ed.finishClose} />}
  <p role="alert">{ed.state.error}</p>
  <div className="row">
    <button type="button" className="btn" disabled={ed.locked} onClick={ed.requestClose}>取消编辑</button>
    <button className="btn pri" disabled={ed.locked}>{ed.state.saving ? '正在保存…' : '保存修改'}</button>
  </div>
</>;

const useEditPhotoHandlers = (ed: ReturnType<typeof useAttemptEditor>) => ({
  onStartPick: (): PhotoOwner | undefined => {
    const cur = ed.read();
    if (!cur) return undefined;
    const pickSeq = cur.photoSeq + 1;
    ed.patch((p) => (p.openId === cur.openId ? { ...p, photoSeq: pickSeq, readingPhotoSeq: null } : p));
    return { id: cur.row.id, openId: cur.openId, pickSeq };
  },
  onChange: (ev: Parameters<typeof reducePhotoDraft>[1], owner?: PhotoOwner) => ed.patch((cur) => applyEditPhotoEvent(cur, owner, (p) => ({ ...p, draft: reducePhotoDraft(p.draft ?? initialPhotoDraft, ev) })) ?? cur),
  onError: (photoError: string, owner?: PhotoOwner) => ed.patch((cur) => applyEditPhotoEvent(cur, owner, (p) => ({ ...p, photoError })) ?? cur),
  onReading: (r: boolean, owner?: PhotoOwner) => ed.patch((cur) => setEditReading(cur, owner, r) ?? cur),
});

export const AttemptEditor = ({ row, close, saved, refresh, closeSignal = 0, onContinue, editKept, editStore }: EditorProps) => {
  const ed = useAttemptEditor(row, close, saved, refresh, editKept, editStore);
  const editor = useRef<HTMLFormElement>(null);
  const restoreField = useLastFieldFocus(editor);
  useFocusFirst(editor);
  useCloseSignal(closeSignal, ed.requestClose);
  const photo = useEditPhotoHandlers(ed);
  return <form ref={editor} className="attempt-editor" aria-label="编辑答题记录" onSubmit={(e) => void ed.onSubmit(e)}>
    <h3>编辑答题记录</h3>
    <EditorFields initial={row} value={ed.state.value} disabled={ed.locked} onChange={(value) => ed.patch((cur) => ({ ...cur, value }))} />
    <AttemptPhotoField ownerId={row.id} existingUrl={row.photo?.url} draft={ed.state.draft} error={ed.state.photoError} disabled={ed.locked} reading={ed.reading} {...photo} />
    <EditorFooter ed={ed} onContinue={() => { ed.setConfirmClose(false); restoreField(); onContinue?.(); }} />
  </form>;
};
