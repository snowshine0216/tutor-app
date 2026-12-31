import { useEffect, useRef, useState } from 'react';
import { KNOWLEDGE_TERMS, LEARNING_STATES, SUBJECT_LABELS, SUBJECTS, type Entry, type Knowledge as RecordInput } from '@tutor/shared';
import { ApiError, saveKnowledge } from '../api';
import { stateLabels } from '../reading/knowledge';
import { Filters, Pager, type Field } from '../list/ListControls';
import { useListQuery } from '../list/useListQuery';
import { blank, EntryForm } from '../knowledge/EntryForm';
import { TopicRow } from '../knowledge/TopicRow';
import { useTopics } from '../knowledge/useTopics';
import { WorksheetOptions } from '../knowledge/WorksheetOptions';
import '../reading/learning.css';
import '../knowledge/notebook.css';

const filters: Field[] = [
  { key: 'subject', label: '筛选科目', type: 'select', options: SUBJECTS.map(s => [s, SUBJECT_LABELS[s][0]]) },
  { key: 'state', label: '筛选掌握情况', type: 'select', options: LEARNING_STATES.map(s => [s, stateLabels[s]]) },
  { key: 'term', label: '筛选年级学期', type: 'select', options: KNOWLEDGE_TERMS.map(t => [t, t]) },
  { key: 'learnedOn', label: '按学习日期筛选', type: 'date' },
];

export const payloadForSave = (draft: RecordInput, initialTerm?: Entry['term']): RecordInput => {
  if (!draft.id || initialTerm === undefined || draft.term !== initialTerm) return draft;
  const { term: _untouched, ...rest } = draft;
  return rest;
};

export const Knowledge = () => {
  const list = useListQuery(['subject', 'state', 'term', 'q', 'learnedOn', 'id']);
  const { page, failed, refresh } = useTopics(list.query);
  const [draft, set] = useState(() => blank());
  const [busy, wait] = useState(false);
  const [status, show] = useState('');
  const [selected, select] = useState<Entry[]>([]);
  const [settings, configure] = useState(false);
  const editor = useRef<HTMLDivElement>(null), editedTerm = useRef<Entry['term'] | undefined>(undefined);
  useEffect(() => {
    if (list.query.id) document.getElementById('review')?.scrollIntoView();
  }, [list.query.id]);
  const chosen = (k: Entry) => selected.some(e => e.id === k.id);
  const available = (k: Entry) => !selected.length || (selected[0].subject === k.subject && selected.length < 50);
  const onPage = page?.entries ?? [];
  const subject = selected[0]?.subject ?? onPage[0]?.subject;
  const eligible = onPage.filter(k => k.subject === subject);
  const all = eligible.length > 0 && eligible.every(chosen);
  const save = async (data: RecordInput, quick = false) => {
    wait(true);
    try {
      const saved = await saveKnowledge(data);
      select(rows => rows.flatMap(r => r.id !== saved.id ? [r] : r.subject === saved.subject ? [saved] : []));
      show('已保存 · ' + saved.topic.slice(0, 45));
      if (!quick) { editedTerm.current = undefined; set(blank(data.subject)); list.clear(); }
      else if (onPage.length === 1 && page && page.page > 1 && list.query.state) list.page(page.page - 1);
      refresh();
    } catch (error) {
      show(error instanceof ApiError && error.status === 409 ? '本科目已有同名记录，请修改名称。' : '保存失败，请再试一次。');
    } finally { wait(false); }
  };
  return <section className="card notebook">
    <div className="row notebook-head"><h2>知识库</h2><a href="#review">查看复习清单 ↓</a></div>
    <div ref={editor}>
      <h3>{draft.id ? '编辑学习记录' : '新增学习记录'}</h3>
      <EntryForm draft={draft} set={set} save={() => void save(payloadForSave(draft, editedTerm.current))} busy={busy} cancel={() => { editedTerm.current = undefined; set(blank()); show(''); }} />
    </div>
    <p role="status" className="note">{status}</p>
    <div className="row notebook-head" id="review"><h3>复习清单</h3>
      <input type="search" value={list.query.q ?? ''} placeholder="搜索知识点、方法或易错点" aria-label="搜索知识点"
        onChange={e => list.change('q', e.target.value)} />
    </div>
    <Filters fields={filters} query={list.query} onChange={list.change} onClear={list.clear} />
    {list.query.id && <button className="btn sm" onClick={list.clear}>查看全部知识点</button>}
    <div className="row topic-select">
      <label><input type="checkbox" checked={all} disabled={!eligible.length || (!all && selected.length >= 50)}
        onChange={() => select(all ? selected.filter(k => !eligible.some(e => e.id === k.id)) :
          [...selected, ...eligible.filter(k => !chosen(k))].slice(0, 50))} />
        全选本页{subject && ' · ' + SUBJECT_LABELS[subject][0]}</label>
      <span>已选 {selected.length} 项</span>
      {!!selected.length && <button className="btn sm" onClick={() => { select([]); configure(false); }}>清空选择</button>}
      <button className="btn sm pri" disabled={!selected.length} onClick={() => configure(!settings)}>{settings ? '收起设置' : '设置练习单'}</button>
    </div>
    <p className="note">每张练习单可跨页选择同一科目的 1–50 个知识点。</p>
    {settings && !!selected.length && <WorksheetOptions entries={selected} close={() => configure(false)} />}
    {failed ? <p role="alert">读取失败。<button className="btn sm" onClick={refresh}>重试</button></p>
      : !page ? <p>加载中…</p> : !onPage.length && <p>没有符合条件的记录。</p>}
    {onPage.map(k => <TopicRow key={k.id} entry={k} busy={busy} disabled={!chosen(k) && !available(k)} selected={chosen(k)}
      toggle={() => select(chosen(k) ? selected.filter(e => e.id !== k.id) : [...selected, k])}
      edit={() => { editedTerm.current = k.term; set(k); show(''); editor.current?.scrollIntoView(); }}
      learned={() => { const { term: _stale, ...rest } = k; void save({ ...rest, state: 'learned' }, true); }} />)}
    {page && <Pager page={page.page} size={page.size} total={page.total} onPage={p => { list.page(p); document.getElementById('review')?.scrollIntoView(); }} />}
  </section>;
};
