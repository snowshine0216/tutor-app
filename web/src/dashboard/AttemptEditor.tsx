import { useEffect, useRef, useState, type FormEvent } from 'react';
import { deleteAttemptPhoto, patchAttempt, post, putAttemptPhoto, type AddedKind, type AttemptRow } from '../api';
import { useKeptOrLocal } from '../keep';
import { cancelAction, isTextChanged, nextLastSaved, nextTextSaved, reducePhotoDraft, saveAttemptWithPhoto, type PhotoDraft } from './attempt-photo';
import { DayField, ErrorTypeField, KindButtons, RightSelectField, SubjectField, TextAreaField } from './AttemptFields';
import { AttemptPhotoField } from './AttemptPhotoField';
import { DirtyConfirm, useBeforeUnload, useFocusFirst } from './DirtyConfirm';
import { EDIT_KEPT_KEY, freshEditKept, type EditKeptState } from './draft-store';
import './management.css';

export const deleteAttempts = (ids: string[]) => post<{ deleted: number }>('/api/attempts/delete', { ids });

const submitAttempt = (initial: AttemptRow, value: AttemptRow, draft: PhotoDraft) =>
  saveAttemptWithPhoto(initial.id, value, draft, { patchAttempt, putPhoto: putAttemptPhoto, deletePhoto: deleteAttemptPhoto }, initial);

const changeKind = (value: AttemptRow, kind: AddedKind): AttemptRow => ({
  ...value, added: kind, right: kind === 'right', err: kind === 'wrong' ? value.err : '',
});

const EditorFields = ({ initial, value, onChange }: { initial: AttemptRow; value: AttemptRow; onChange: (v: AttemptRow) => void }) => {
  const isOwn = value.added !== undefined;
  return <>
    {isOwn && value.added && <KindButtons value={value.added} onChange={(kind) => onChange(changeKind(value, kind))} />}
    <SubjectField value={value.subject} onChange={(subject) => onChange({ ...value, subject })} />
    <DayField label="答题日期" value={value.day} onChange={(day) => onChange({ ...value, day })} />
    <TextAreaField label="知识点" max={80} required={initial.skill.trim() !== ''} value={value.skill} onChange={(skill) => onChange({ ...value, skill })} />
    <TextAreaField label="题目" max={600} rows={3} required={initial.question.trim() !== ''} value={value.question} onChange={(question) => onChange({ ...value, question })} />
    {value.added !== 'saved' && <TextAreaField label="孩子的答案" max={200} value={value.student} onChange={(student) => onChange({ ...value, student })} />}
    <TextAreaField label="正确答案" max={200} value={value.correct} onChange={(correct) => onChange({ ...value, correct })} />
    {!isOwn && <RightSelectField value={value.right} onChange={(right) => onChange({ ...value, right })} />}
    {(!isOwn || value.added === 'wrong') && <ErrorTypeField value={value.err} onChange={(err) => onChange({ ...value, err })} />}
  </>;
};

const useCloseSignal = (closeSignal: number, requestClose: () => void) => {
  const seen = useRef(closeSignal);
  useEffect(() => {
    if (closeSignal !== seen.current) { seen.current = closeSignal; requestClose(); }
  }, [closeSignal]); // eslint-disable-line react-hooks/exhaustive-deps
};

const useAttemptEditor = (row: AttemptRow, close: () => void, saved: () => void, refresh?: () => void) => {
  const [kept, setKept] = useKeptOrLocal<EditKeptState | null>(EDIT_KEPT_KEY, freshEditKept(row));
  const cur = kept && kept.row.id === row.id ? kept : freshEditKept(row);
  const [busy, setBusy] = useState(false), [reading, setReading] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const patch = (fn: (prev: EditKeptState) => EditKeptState) => setKept((prev) => fn(prev && prev.row.id === row.id ? prev : freshEditKept(row)));
  const dirty = isTextChanged(cur.lastSaved, cur.value) || cur.draft.kind !== 'keep';
  const finishClose = () => { setConfirmClose(false); close(); if (cancelAction(cur.textSaved).refresh) refresh?.(); };
  const requestClose = () => { if (dirty) setConfirmClose(true); else finishClose(); };
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!dirty) { finishClose(); return; }
    setBusy(true); setConfirmClose(false); patch((p) => ({ ...p, error: '' }));
    const outcome = await submitAttempt(cur.lastSaved, cur.value, cur.draft);
    setBusy(false);
    if (outcome.ok) saved();
    else patch((p) => ({ ...p, lastSaved: nextLastSaved(p.lastSaved, p.value, outcome), textSaved: nextTextSaved(p.textSaved, outcome), error: outcome.message }));
  };
  return { cur, dirty, patch, locked: busy || reading, confirmClose, setConfirmClose, finishClose, requestClose, onSubmit, setReading };
};

export const AttemptEditor = ({ row, close, saved, refresh, closeSignal = 0, onContinue }: {
  row: AttemptRow; close: () => void; saved: () => void; refresh?: () => void; closeSignal?: number; onContinue?: () => void;
}) => {
  const ed = useAttemptEditor(row, close, saved, refresh);
  const editor = useRef<HTMLFormElement>(null);
  useFocusFirst(editor);
  useBeforeUnload(ed.dirty);
  useCloseSignal(closeSignal, ed.requestClose);
  return <form ref={editor} className="attempt-editor" aria-label="编辑答题记录" onSubmit={(e) => void ed.onSubmit(e)}>
    <h3>编辑答题记录</h3>
    <EditorFields initial={row} value={ed.cur.value} onChange={(value) => ed.patch((p) => ({ ...p, value }))} />
    <AttemptPhotoField existingUrl={row.photo?.url} draft={ed.cur.draft} error={ed.cur.photoError} disabled={ed.locked}
      onChange={(ev) => ed.patch((p) => ({ ...p, draft: reducePhotoDraft(p.draft, ev) }))}
      onError={(photoError) => ed.patch((p) => ({ ...p, photoError }))} onReading={ed.setReading} />
    {ed.confirmClose && <DirtyConfirm onContinue={() => { ed.setConfirmClose(false); onContinue?.(); }} onDiscard={ed.finishClose} />}
    <p role="alert">{ed.cur.error}</p>
    <div className="row"><button type="button" className="btn" disabled={ed.locked} onClick={ed.requestClose}>取消编辑</button><button className="btn pri" disabled={ed.locked}>保存修改</button></div>
  </form>;
};
