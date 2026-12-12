import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { saveKnowledge, setKnowledgeLink, type AttemptRow } from '../api';
import { useTopics } from '../knowledge/useTopics';
import { Pager } from '../list/ListControls';
import { practiseTopic, stateLabels } from '../reading/knowledge';

type Props = { row: AttemptRow; refresh: () => void };
const LinkPicker = ({ row, refresh }: Props) => {
  const [text, search] = useState('');
  const [number, go] = useState(1);
  const [error, fail] = useState(false);
  const [busy, wait] = useState(false);
  const { page, failed } = useTopics({ subject: row.subject, q: text, page: String(number) });
  const change = async (link: boolean, id?: number) => {
    wait(true); fail(false);
    try {
      const target = id ?? (await saveKnowledge({
        subject: row.subject, topic: text.trim() || row.question, state: 'review', note: '', learnedOn: row.day,
      }, true)).id;
      await setKnowledgeLink(row.id, target, link);
      refresh();
    } catch { fail(true); }
    finally { wait(false); }
  };
  return <div className="topic-picker">
    {row.links?.map(k => <div key={k.id}>{k.topic}<button className="btn sm" disabled={busy}
      onClick={() => void change(false, k.id)}>取消关联</button></div>)}
    <input type="search" placeholder="查找同科目的知识点" aria-label="查找知识点" value={text}
      onChange={e => { search(e.target.value); go(1); }} />
    {page?.entries.filter(k => !row.links?.some(x => x.id === k.id)).map(k => <div key={k.id}>
      <span>{k.topic}</span><button className="btn sm" disabled={busy} onClick={() => void change(true, k.id)}>关联</button>
    </div>)}
    {page && page.total > page.size && <Pager page={number} total={page.total} size={page.size} onPage={go} />}
    <button className="btn sm" disabled={busy} onClick={() => void change(true)}>将{text.trim() ? '搜索词' : '这道题'}记入知识库并关联</button>
    {(failed || error) && <p role="alert">关联失败，请重试。</p>}
  </div>;
};

export const KnowledgeLinks = ({ row, refresh }: Props) => {
  const navigate = useNavigate();
  const [open, toggle] = useState(false);
  const [failed, fail] = useState(false);
  const choose = async (id: number, linked: boolean) => {
    fail(false);
    try { await setKnowledgeLink(row.id, id, linked); refresh(); }
    catch { fail(true); }
  };
  const links = row.links ?? [];
  return <div className="knowledge-links">
    {links.length > 0 && <b>关联知识点</b>}
    {links.map(k => <div className="linked-topic" key={k.id}>
      <Link to={'/parent/knowledge?id=' + k.id + '#review'}>{k.topic}</Link>
      <div className="row">{k.learnedOn} · {stateLabels[k.state]}
        <button className="btn sm" onClick={() => navigate('/practice', { state: practiseTopic(k) })}>针对练习</button>
      </div>
      {(k.note || k.pitfalls) && <details><summary>熟悉的方法与易错点</summary>
        {k.note && <p>{k.note}</p>}{k.pitfalls && <p>易错点　{k.pitfalls}</p>}</details>}
    </div>)}
    {row.suggestions?.map(k => <div key={k.id} className="row">建议关联 · {k.topic.slice(0, 80)}
      <button className="btn sm" onClick={() => void choose(k.id, true)}>确认关联</button>
      <button className="btn sm" onClick={() => void choose(k.id, false)}>忽略</button></div>)}
    {failed && <p role="alert">关联失败，请重试。</p>}
    <button className="btn sm" aria-expanded={open} onClick={() => toggle(!open)}>
      {open ? '收起关联' : links.length ? '修改关联' : '关联知识点'}
    </button>
    {open && <LinkPicker row={row} refresh={() => { toggle(false); refresh(); }} />}
  </div>;
};
