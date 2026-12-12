import { useEffect, useRef, useState } from 'react';
import { SUBJECTS, SUBJECT_LABELS, ERROR_LABELS } from '@tutor/shared';
import { post, call, type AttemptRow } from '../api';
import './management.css';

export const deleteAttempts = (ids: string[]) => post<{ deleted: number }>('/api/attempts/delete', { ids });
export const AttemptEditor = ({ row, close, saved }: { row: AttemptRow; close: () => void; saved: () => void }) => {
  const [value, set] = useState(row), [busy, wait] = useState(false), [error, show] = useState('');
  const editor = useRef<HTMLFormElement>(null);
  useEffect(() => { editor.current?.scrollIntoView({ block: 'start' }); }, []);
  const field = (key: 'skill' | 'question' | 'student' | 'correct' | 'day', label: string, max: number) => <label>{label}
    {key === 'day' ? <input type="date" required value={value[key]} onChange={e => set({ ...value, [key]: e.target.value })} />
      : <textarea required={key === 'skill' || key === 'question'} rows={key === 'question' ? 3 : 2} maxLength={max} value={value[key]} onChange={e => set({ ...value, [key]: e.target.value })} />}</label>;
  return <form ref={editor} className="attempt-editor" aria-label="编辑答题记录" onSubmit={async e => {
    e.preventDefault(); wait(true); show('');
    try {
      await call(`/api/attempts/${encodeURIComponent(row.id)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) });
      saved();
    } catch (error) { show(error instanceof Error ? error.message : '保存失败，请重试。'); }
    finally { wait(false); }
  }}>
    <h3>编辑答题记录</h3>
    <label>科目<select value={value.subject} onChange={e => set({ ...value, subject: e.target.value as AttemptRow['subject'] })}>{SUBJECTS.map(s => <option key={s} value={s}>{SUBJECT_LABELS[s][0]}</option>)}</select></label>
    {field('day', '答题日期', 10)}{field('skill', '知识点', 80)}{field('question', '题目', 600)}{field('student', '孩子的答案', 200)}{field('correct', '正确答案', 200)}
    <label>对错状态<select value={String(value.right)} onChange={e => set({ ...value, right: e.target.value === 'true' })}><option value="true">正确</option><option value="false">错误</option></select></label>
    <label>错误类型<input maxLength={20} list="error-types" value={value.err} onChange={e => set({ ...value, err: e.target.value })} /><datalist id="error-types">{Object.entries(ERROR_LABELS).map(([k,v]) => <option key={k} value={k}>{v[0]}</option>)}</datalist></label>
    <p role="alert">{error}</p><div className="row"><button type="button" className="btn" disabled={busy} onClick={close}>取消编辑</button><button className="btn pri" disabled={busy}>保存修改</button></div>
  </form>;
};
