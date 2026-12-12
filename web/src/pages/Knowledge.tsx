import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { LEARNING_STATES, SUBJECT_LABELS, SUBJECTS, type Entry, type Knowledge as RecordInput } from '@tutor/shared';
import { getKnowledge, saveKnowledge } from '../api';
import { practiseTopic, stateLabels } from '../reading/knowledge';
import '../reading/learning.css';

const blank: RecordInput = { subject: 'math', topic: '', state: 'learned', note: '' };
const same = (a: RecordInput, b: RecordInput) => a.subject === b.subject && a.topic.toLowerCase() === b.topic.toLowerCase();

export const Knowledge = () => {
  const [entry, set] = useState(blank);
  const [entries, list] = useState<Entry[]>([]);
  const [filter, filterBy] = useState('');
  const [busy, wait] = useState(true);
  const [status, show] = useState('');
  const navigate = useNavigate();
  useEffect(() => {
    let active = true;
    getKnowledge().then(r => { if (active) list(r.entries); }).catch(() => show('暂时读不到记录，请刷新。')).finally(() => wait(false));
    return () => { active = false; };
  }, []);
  const save = async (data: RecordInput) => {
    wait(true);
    try {
      const updated = await saveKnowledge(data);
      list(all => [updated, ...all.filter(k => !same(k, updated))]);
      show('已保存 · ' + updated.topic);
      set({ ...blank, subject: data.subject }); filterBy('');
    } catch { show('保存失败，请再试一次。'); }
    finally { wait(false); }
  };
  const visible = entries.filter(k => !filter || k.state === filter);
  return <section className="card notebook">
    <h2>知识库</h2>
    <p>记下孩子学过的方法和还不熟悉的词。喵老师讲题前会先看这里。</p>
    <form className="learning-form" onSubmit={e => { e.preventDefault(); void save(entry); }}>
      <label>科目<select value={entry.subject} onChange={e => set({ ...entry, subject: e.target.value as RecordInput['subject'] })}>
        {SUBJECTS.map(s => <option key={s} value={s}>{SUBJECT_LABELS[s][0]}</option>)}</select></label>
      <label>知识点、词语或题目<input placeholder="例如 凑十法" required maxLength={400} value={entry.topic} onChange={e => set({ ...entry, topic: e.target.value })} /></label>
      <label>掌握情况<select value={entry.state} onChange={e => set({ ...entry, state: e.target.value as RecordInput['state'] })}>
        {LEARNING_STATES.map(s => <option key={s} value={s}>{stateLabels[s]}</option>)}</select></label>
      <label>熟悉的方法或例子（可选）<input placeholder="先摆十格框，再数剩下的" value={entry.note} maxLength={160} onChange={e => set({ ...entry, note: e.target.value })} /></label>
      <button className="btn pri" disabled={busy || !entry.topic.trim()}>保存记录</button>
    </form>
    <p role="status" className="note">{status}</p>
    <div className="row"><h3>复习清单</h3>
      <select aria-label="筛选掌握情况" value={filter} onChange={e => filterBy(e.target.value)}><option value="">全部</option>
        {LEARNING_STATES.map(s => <option key={s} value={s}>{stateLabels[s]}</option>)}</select>
    </div>
    {!visible.length && !busy && <p className="note">这里还没有记录。也可以在「拍照读题」里记下生词。</p>}
    {visible.map(k => <article key={k.subject + k.topic} className="learning-row">
      <div><small>{SUBJECT_LABELS[k.subject][0]} · {stateLabels[k.state]} · {new Date(k.updated).toLocaleDateString('zh-CN')}</small>
        <strong>{k.topic}</strong>{k.note}</div>
      <div className="row">
        <button className="btn sm" onClick={() => { set(k); show('修改后点保存记录'); window.scrollTo(0, 0); }}>编辑</button>
        {k.state !== 'learned' && <button className="btn sm" disabled={busy} onClick={() => void save({ ...k, state: 'learned' })}>已学会</button>}
        <button className="btn sm pri" onClick={() => navigate('/practice', { state: practiseTopic(k) })}>生成练习单</button>
      </div>
    </article>)}
  </section>;
};
