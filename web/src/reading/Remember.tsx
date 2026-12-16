import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { Knowledge } from '@tutor/shared';
import { post, saveKnowledge } from '../api';
import { practiseTopic, stateLabels } from './knowledge';

export const Remember = ({ entry, review }: { entry: Knowledge; review?: { id: string; n: number } }) => {
  const [saved, set] = useState<Knowledge>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  const navigate = useNavigate();
  const save = async () => {
    wait(true); fail(false);
    try {
      if (review) {
        await post('/api/read/review', review);
        set(entry);
      } else set(await saveKnowledge(entry, true));
    }
    catch { fail(true); }
    finally { wait(false); }
  };
  const label = entry.state === 'unknown' ? '记为生词' : '记为待复习题';
  return <div className="row">
    {saved ? <>
      <span className="ok" role="status">{review ? '已记入学习情况' : '已记入知识库 · ' + stateLabels[saved.state]}</span>
      <button className="btn sm" onClick={() => navigate('/practice', { state: practiseTopic(saved) })}>生成练习单</button>
    </> : <button disabled={busy} className="btn sm" aria-label={label + ' ' + entry.topic} onClick={() => void save()}>{entry.state === 'unknown' && !entry.note ? `记为生词 · ${entry.topic}` : busy ? '正在记录…' : label}</button>}
    {error && <span role="alert">没能记下来，请再试试。</span>}
  </div>;
};
