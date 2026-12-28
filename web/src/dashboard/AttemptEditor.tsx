import { useEffect, useRef, useState, type FormEvent } from 'react';
import { call, deleteAttemptPhoto, post, putAttemptPhoto, type AddedKind, type AttemptRow } from '../api';
import { cancelAction, initialPhotoDraft, isTextChanged, nextLastSaved, nextTextSaved, reducePhotoDraft, saveAttemptWithPhoto, type PhotoDraft } from './attempt-photo';
import { DayField, ErrorTypeField, KindButtons, RightSelectField, SubjectField, TextAreaField } from './AttemptFields';
import { AttemptPhotoField } from './AttemptPhotoField';
import './management.css';

export const deleteAttempts = (ids: string[]) => post<{ deleted: number }>('/api/attempts/delete', { ids });

const submitAttempt = (initial: AttemptRow, value: AttemptRow, draft: PhotoDraft) =>
  saveAttemptWithPhoto(initial.id, value, draft, {
    patchAttempt: (rowId, body) => call(`/api/attempts/${encodeURIComponent(rowId)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    putPhoto: putAttemptPhoto,
    deletePhoto: deleteAttemptPhoto,
  }, initial);

const changeKind = (value: AttemptRow, kind: AddedKind): AttemptRow => ({
  ...value,
  added: kind,
  right: kind === 'right',
  err: kind === 'wrong' ? value.err : '',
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

const useAttemptEditor = (row: AttemptRow, close: () => void, saved: () => void, refresh?: () => void) => {
  const [value, setValue] = useState(row), [lastSaved, setLastSaved] = useState(row);
  const [draft, setDraft] = useState<PhotoDraft>(initialPhotoDraft);
  const [busy, setBusy] = useState(false), [reading, setReading] = useState(false);
  const [textSaved, setTextSaved] = useState(false);
  const [error, setError] = useState(''), [photoError, setPhotoError] = useState('');
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isTextChanged(lastSaved, value) && draft.kind === 'keep') { close(); if (cancelAction(textSaved).refresh) refresh?.(); return; }
    setBusy(true); setError('');
    const outcome = await submitAttempt(lastSaved, value, draft);
    setBusy(false);
    if (outcome.ok) saved();
    else { setLastSaved((prev) => nextLastSaved(prev, value, outcome)); setTextSaved((prev) => nextTextSaved(prev, outcome)); setError(outcome.message); }
  };
  const onCancel = () => { close(); if (cancelAction(textSaved).refresh) refresh?.(); };
  return { value, setValue, draft, setDraft, locked: busy || reading, error, photoError, setPhotoError, setReading, onSubmit, onCancel };
};

export const AttemptEditor = ({ row, close, saved, refresh }: { row: AttemptRow; close: () => void; saved: () => void; refresh?: () => void }) => {
  const ed = useAttemptEditor(row, close, saved, refresh);
  const editor = useRef<HTMLFormElement>(null);
  useEffect(() => { editor.current?.scrollIntoView({ block: 'start' }); }, []);
  return <form ref={editor} className="attempt-editor" aria-label="编辑答题记录" onSubmit={(e) => void ed.onSubmit(e)}>
    <h3>编辑答题记录</h3>
    <EditorFields initial={row} value={ed.value} onChange={ed.setValue} />
    <AttemptPhotoField existingUrl={row.photo?.url} draft={ed.draft} error={ed.photoError} disabled={ed.locked} onChange={(ev) => ed.setDraft((d) => reducePhotoDraft(d, ev))} onError={ed.setPhotoError} onReading={ed.setReading} />
    <p role="alert">{ed.error}</p>
    <div className="row"><button type="button" className="btn" disabled={ed.locked} onClick={ed.onCancel}>取消编辑</button><button className="btn pri" disabled={ed.locked}>保存修改</button></div>
  </form>;
};
