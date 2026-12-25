import { useEffect, useRef, useState, type FormEvent } from 'react';
import { SUBJECTS, SUBJECT_LABELS, ERROR_LABELS } from '@tutor/shared';
import { call, deleteAttemptPhoto, post, putAttemptPhoto, type AttemptRow } from '../api';
import { cancelAction, initialPhotoDraft, isTextChanged, nextLastSaved, nextTextSaved, reducePhotoDraft, saveAttemptWithPhoto, type PhotoDraft } from './attempt-photo';
import { AttemptPhotoField } from './AttemptPhotoField';
import './management.css';

export const deleteAttempts = (ids: string[]) => post<{ deleted: number }>('/api/attempts/delete', { ids });

const submitAttempt = (initial: AttemptRow, value: AttemptRow, draft: PhotoDraft) =>
  saveAttemptWithPhoto(initial.id, value, draft, {
    patchAttempt: (rowId, body) => call(`/api/attempts/${encodeURIComponent(rowId)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    putPhoto: putAttemptPhoto,
    deletePhoto: deleteAttemptPhoto,
  }, initial);

const TextField = ({ name, label, max, initial, value, onChange }: {
  name: 'skill' | 'question' | 'student' | 'correct' | 'day'; label: string; max: number; initial: AttemptRow; value: AttemptRow; onChange: (v: AttemptRow) => void;
}) => <label>{label}{name === 'day'
  ? <input type="date" required value={value[name]} onChange={(e) => onChange({ ...value, [name]: e.target.value })} />
  : <textarea required={(name === 'skill' || name === 'question') && initial[name].trim() !== ''} rows={name === 'question' ? 3 : 2} maxLength={max} value={value[name]} onChange={(e) => onChange({ ...value, [name]: e.target.value })} />}</label>;

const EditorFields = ({ initial, value, onChange }: { initial: AttemptRow; value: AttemptRow; onChange: (v: AttemptRow) => void }) => <>
  <label>科目<select value={value.subject} onChange={(e) => onChange({ ...value, subject: e.target.value as AttemptRow['subject'] })}>{SUBJECTS.map((s) => <option key={s} value={s}>{SUBJECT_LABELS[s][0]}</option>)}</select></label>
  <TextField name="day" label="答题日期" max={10} initial={initial} value={value} onChange={onChange} />
  <TextField name="skill" label="知识点" max={80} initial={initial} value={value} onChange={onChange} />
  <TextField name="question" label="题目" max={600} initial={initial} value={value} onChange={onChange} />
  <TextField name="student" label="孩子的答案" max={200} initial={initial} value={value} onChange={onChange} />
  <TextField name="correct" label="正确答案" max={200} initial={initial} value={value} onChange={onChange} />
  <label>对错状态<select value={String(value.right)} onChange={(e) => onChange({ ...value, right: e.target.value === 'true' })}><option value="true">正确</option><option value="false">错误</option></select></label>
  <label>错误类型<input maxLength={20} list="error-types" value={value.err} onChange={(e) => onChange({ ...value, err: e.target.value })} /><datalist id="error-types">{Object.entries(ERROR_LABELS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</datalist></label>
</>;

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
