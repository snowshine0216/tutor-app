import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { formatKnowledgeTerm, SUBJECT_LABELS } from '@tutor/shared';
import type { Topic } from '../api';
import { practiseTopic, stateLabels } from '../reading/knowledge';

type Props = { entry: Topic; selected: boolean; disabled: boolean; busy: boolean; toggle: () => void; edit: () => void; learned: () => void };
export const TopicRow = ({ entry: k, selected, disabled, busy, toggle, edit, learned }: Props) => {
  const [expanded, expand] = useState(false);
  const navigate = useNavigate();
  const { total, wrong, recent } = k.stats;
  const hasMore = k.topic.length > 20 || k.topic.includes('\n') || k.note || k.pitfalls || recent.length;
  return <article className={'topic-row' + (selected ? ' selected' : '')}>
    <div className="row topic-line">
      <label><input type="checkbox" checked={selected} disabled={disabled} onChange={toggle} aria-label={'选择 ' + k.topic.slice(0, 80)} />
        {SUBJECT_LABELS[k.subject][0]} · {formatKnowledgeTerm(k.grade, k.semester)} · {k.learnedOn}</label>
      <span className={'state-' + k.state}>{stateLabels[k.state]}</span>
    </div>
    <div className={expanded ? 'topic-detail' : 'topic-detail compact'}>
      <strong>{k.topic}</strong>
      {k.note && <p><b>熟悉的方法或例子</b>　{k.note}</p>}
      {k.pitfalls && <p><b>易错点</b>　{k.pitfalls}</p>}
    </div>
    <div className="row topic-stats">
      <Link to={'/parent/dashboard?knowledgeId=' + k.id}>关联错题 {wrong} 道</Link>
      {total > 0 && <span>已答 {total} 道 · 正确率 {Math.round((total - wrong) * 100 / total)}%</span>}
    </div>
    {expanded && recent.length > 0 && <div className="topic-recent"><b>最近错题</b>
      {recent.map(a => <p key={a.id}>{a.day}　{a.question}</p>)}</div>}
    <div className="row topic-actions">
      {Boolean(hasMore) && <button className="btn sm" aria-expanded={expanded} onClick={() => expand(!expanded)}>{expanded ? '收起' : '展开'}</button>}
      <button className="btn sm" disabled={busy} onClick={edit}>编辑</button>
      {k.state !== 'learned' && <button className="btn sm" disabled={busy} onClick={learned}>已学会</button>}
      <button className="btn sm" onClick={() => navigate('/practice', { state: practiseTopic(k) })}>生成练习单</button>
    </div>
  </article>;
};
