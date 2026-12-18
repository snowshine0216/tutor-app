import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { Knowledge } from '@tutor/shared';
import { post, saveKnowledge, type ReadingMistake } from '../api';
import { practiseTopic, stateLabels } from './knowledge';

export const Remember = ({ entry, review, autoSaved, onMistake }: {
  entry: Knowledge; review?: { id: string; n: number }; autoSaved?: ReadingMistake | null; onMistake?: (m: ReadingMistake) => void;
}) => {
  const [saved, set] = useState<Knowledge>();
  const [mistake, setMistake] = useState<ReadingMistake | null>(null);
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  const navigate = useNavigate();
  const save = async () => {
    wait(true); fail(false);
    try {
      if (review) {
        const res = await post<{ saved: boolean; mistake?: ReadingMistake }>('/api/read/review', review);
        if (res.mistake) {
          setMistake(res.mistake);
          onMistake?.(res.mistake);
        }
        set(entry);
      } else set(await saveKnowledge(entry, true));
    }
    catch { fail(true); }
    finally { wait(false); }
  };
  const label = entry.state === 'unknown' ? '记为生词' : '记为待复习题';
  const effective = mistake ?? autoSaved ?? null;
  const reviewStatus = effective ? `已记入学习情况（错题本 · 第 ${effective.failCount} 次）` : '已记入学习情况（错题本）';
  return <div className="row">
    {saved ? <>
      <span className="ok" role="status">{review ? reviewStatus : '已记入知识库 · ' + stateLabels[saved.state]}</span>
      <button className="btn sm" onClick={() => navigate('/practice', { state: practiseTopic(saved) })}>生成练习单</button>
    </> : <>
      {review && autoSaved && <span className="ok" role="status">已自动加入学习情况（第 {autoSaved.failCount} 次）</span>}
      <button disabled={busy} className="btn sm" aria-label={label + ' ' + entry.topic} onClick={() => void save()}>{entry.state === 'unknown' && !entry.note ? `记为生词 · ${entry.topic}` : busy ? '正在记录…' : label}</button>
    </>}
    {error && <span role="alert">没能记下来，请再试试。</span>}
  </div>;
};
