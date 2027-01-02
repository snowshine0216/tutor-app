import { useLayoutEffect, useRef } from 'react';
import {
  DEFAULT_KNOWLEDGE_GRADE, DEFAULT_KNOWLEDGE_SEMESTER, KNOWLEDGE_GRADES, KNOWLEDGE_SEMESTER_VALUES,
  LEARNING_STATES, NOTE_LIMITS, SUBJECT_LABELS, SUBJECTS,
  type Knowledge, type KnowledgeGrade, type KnowledgeSemester,
} from '@tutor/shared';
import { stateLabels } from '../reading/knowledge';

export const blank = (subject: Knowledge['subject'] = 'math'): Knowledge => {
  const d = new Date();
  const learnedOn = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return {
    subject, learnedOn,
    grade: DEFAULT_KNOWLEDGE_GRADE, semester: DEFAULT_KNOWLEDGE_SEMESTER,
    topic: '', state: 'learned', note: '', pitfalls: '',
  };
};

const fields = {
  topic: ['知识点、词语或题目', '例如  有关“差”的应用题（上）'],
  note: ['熟悉的方法或例子（可选）', '例如  把两排小球对齐，再数一数多出来的部分。'],
  pitfalls: ['易错点（可选）', '例如  看到“多”就用加法，忘了先看谁比谁多。'],
} as const;

type Field = keyof typeof fields;
const TextField = ({ field, value, change }: { field: Field; value: string; change: (text: string) => void }) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [title, placeholder] = fields[field];
  const count = [...value].length;
  const max = NOTE_LIMITS[field];
  useLayoutEffect(() => {
    const box = ref.current!;
    box.style.height = 'auto';
    box.style.height = (box.scrollHeight + 4) + 'px';
    box.setCustomValidity(count > max ? '字数超过上限，请缩短内容。' : '');
  }, [value, count, max]);
  return <label className={'lesson-text field-' + field}>
    <span>{title}<small aria-hidden className={count > max ? 'bad' : ''}>{count} / {max}</small></span>
    <textarea ref={ref} rows={field === 'topic' ? 2 : 4} aria-label={title} required={field === 'topic'}
      placeholder={placeholder} value={value} onChange={e => change(e.target.value)} />
  </label>;
};

type Props = { draft: Knowledge; set: (v: Knowledge) => void; save: () => void; cancel: () => void; busy: boolean };
export const EntryForm = ({ draft, set, save, cancel, busy }: Props) => (
  <form className="lesson-editor" onSubmit={e => { e.preventDefault(); save(); }}>
    <div className="lesson-meta">
      <label>科目<select value={draft.subject} onChange={e => set({ ...draft, subject: e.target.value as Knowledge['subject'] })}>
        {SUBJECTS.map(s => <option key={s} value={s}>{SUBJECT_LABELS[s][0]}</option>)}</select></label>
      <label>年级<select value={draft.grade ?? DEFAULT_KNOWLEDGE_GRADE} onChange={e => set({ ...draft, grade: e.target.value as KnowledgeGrade })}>
        {KNOWLEDGE_GRADES.map(g => <option key={g} value={g}>{g}</option>)}</select></label>
      <label>学期<select value={draft.semester ?? DEFAULT_KNOWLEDGE_SEMESTER} onChange={e => set({ ...draft, semester: e.target.value as KnowledgeSemester })}>
        {KNOWLEDGE_SEMESTER_VALUES.map(s => <option key={s || 'all'} value={s}>{s || '全部'}</option>)}</select></label>
      <label>学习日期<input type="date" value={draft.learnedOn} required onChange={e => set({ ...draft, learnedOn: e.target.value })} /></label>
      <label>掌握情况<select value={draft.state} onChange={e => set({ ...draft, state: e.target.value as Knowledge['state'] })}>
        {LEARNING_STATES.map(s => <option key={s} value={s}>{stateLabels[s]}</option>)}</select></label>
    </div>
    {(Object.keys(fields) as Field[]).map(field => <TextField key={field} field={field} value={draft[field] ?? ''}
      change={text => set({ ...draft, [field]: text })} />)}
    <div className="row">
      <button type="button" className="btn" disabled={busy} onClick={cancel}>取消</button>
      <button className="btn pri" disabled={busy || !draft.topic.trim()}>{draft.id ? '保存修改' : '保存记录'}</button>
    </div>
  </form>
);
