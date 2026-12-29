import { useEffect, useRef, useState, type FormEvent } from 'react';
import { call, deleteAttemptPhoto, post, putAttemptPhoto, type AddedKind, type AttemptRow } from '../api';
import { cancelAction, initialPhotoDraft, isTextChanged, nextLastSaved, nextTextSaved, reducePhotoDraft, saveAttemptWithPhoto, type PhotoDraft } from './attempt-photo';
import { DayField, ErrorTypeField, KindButtons, RightSelectField, SubjectField, TextAreaField } from './AttemptFields';
import { AttemptPhotoField } from './AttemptPhotoField';
import { DirtyConfirm, useBeforeUnload, useFocusFirst } from './DirtyConfirm';
import type { EditKeptState } from './draft-store';
import './management.css';

export const deleteAttempts = (ids: string[]) => post<{ deleted: number }>('/api/attempts/delete', { ids });

const submitAttempt = (initial: AttemptRow, value: AttemptRow, draft: PhotoDraft) =>
  saveAttemptWithPhoto(initial.id, value, draft, {
    patchAttempt: (rowId, body) => call(`/api/attempts/${encodeURIComponent(rowId)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    putPhoto: putAttemptPhoto,
    deletePhoto: deleteAttemptPhoto,
  }, initial);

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

const useEditorFieldsState = (row: AttemptRow, initialDraft?: EditKeptState) => {
  const [value, setValue] = useState(initialDraft?.value ?? row);
  const [lastSaved, setLastSaved] = useState(initialDraft?.lastSaved ?? row);
  const [draft, setDraft] = useState<PhotoDraft>(initialDraft?.draft ?? initialPhotoDraft);
  const [busy, setBusy] = useState(false), [reading, setReading] = useState(false);
  const [textSaved, setTextSaved] = useState(initialDraft?.textSaved ?? false);
  const [error, setError] = useState(initialDraft?.error ?? '');
  const [photoError, setPhotoError] = useState(initialDraft?.photoError ?? '');
  const [confirmClose, setConfirmClose] = useState(false);
  return { value, setValue, lastSaved, setLastSaved, draft, setDraft, busy, setBusy, reading, setReading, textSaved, setTextSaved, error, setError, photoError, setPhotoError, confirmClose, setConfirmClose };
};

const useAttemptEditor = (row: AttemptRow, close: () => void, saved: () => void, refresh?: () => void, initialDraft?: EditKeptState, onDraftChange?: (next: EditKeptState) => void) => {
  const s = useEditorFieldsState(row, initialDraft);
  useEffect(() => { onDraftChange?.({ row, value: s.value, lastSaved: s.lastSaved, draft: s.draft, textSaved: s.textSaved, error: s.error, photoError: s.photoError }); }, [row, s.value, s.lastSaved, s.draft, s.textSaved, s.error, s.photoError]); // eslint-disable-line react-hooks/exhaustive-deps
  const textDirty = isTextChanged(s.lastSaved, s.value);
  const finishClose = () => { s.setConfirmClose(false); close(); if (cancelAction(s.textSaved).refresh) refresh?.(); };
  const requestClose = () => { if (textDirty || (!s.textSaved && s.draft.kind !== 'keep')) s.setConfirmClose(true); else finishClose(); };
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!textDirty && s.draft.kind === 'keep') { finishClose(); return; }
    s.setBusy(true); s.setConfirmClose(false); s.setError('');
    const outcome = await submitAttempt(s.lastSaved, s.value, s.draft);
    s.setBusy(false);
    if (outcome.ok) saved();
    else { s.setLastSaved((p) => nextLastSaved(p, s.value, outcome)); s.setTextSaved((p) => nextTextSaved(p, outcome)); s.setError(outcome.message); }
  };
  return { ...s, dirty: textDirty || s.draft.kind !== 'keep', locked: s.busy || s.reading, finishClose, requestClose, onSubmit };
};

export const AttemptEditor = ({ row, close, saved, refresh, closeSignal = 0, onContinue, initialDraft, onDraftChange }: {
  row: AttemptRow; close: () => void; saved: () => void; refresh?: () => void; closeSignal?: number; onContinue?: () => void;
  initialDraft?: EditKeptState; onDraftChange?: (next: EditKeptState) => void;
}) => {
  const ed = useAttemptEditor(row, close, saved, refresh, initialDraft, onDraftChange);
  const editor = useRef<HTMLFormElement>(null);
  useFocusFirst(editor);
  useBeforeUnload(ed.dirty);
  useCloseSignal(closeSignal, ed.requestClose);
  return <form ref={editor} className="attempt-editor" aria-label="编辑答题记录" onSubmit={(e) => void ed.onSubmit(e)}>
    <h3>编辑答题记录</h3>
    <EditorFields initial={row} value={ed.value} onChange={ed.setValue} />
    <AttemptPhotoField existingUrl={row.photo?.url} draft={ed.draft} error={ed.photoError} disabled={ed.locked}
      onChange={(ev) => ed.setDraft((d) => reducePhotoDraft(d, ev))} onError={ed.setPhotoError} onReading={ed.setReading} />
    {ed.confirmClose && <DirtyConfirm onContinue={() => { ed.setConfirmClose(false); onContinue?.(); }} onDiscard={ed.finishClose} />}
    <p role="alert">{ed.error}</p>
    <div className="row"><button type="button" className="btn" disabled={ed.locked} onClick={ed.requestClose}>取消编辑</button><button className="btn pri" disabled={ed.locked}>保存修改</button></div>
  </form>;
};
