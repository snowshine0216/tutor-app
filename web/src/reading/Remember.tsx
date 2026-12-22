import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { Knowledge } from '@tutor/shared';
import { post, saveKnowledge, type ReadingFigure, type ReadingMistake } from '../api';
import { practiseTopic, stateLabels } from './knowledge';
import { confirmedReview, receiptLabel, type ReviewResponse } from './receipts';

// Vocabulary and other knowledge entries: one local save, one practice action.
export const Remember = ({ entry }: { entry: Knowledge }) => {
  const [saved, set] = useState<Knowledge>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  const navigate = useNavigate();
  const save = async () => {
    wait(true); fail(false);
    try { set(await saveKnowledge(entry, true)); }
    catch { fail(true); }
    finally { wait(false); }
  };
  const label = entry.state === 'unknown' ? '记为生词' : '记为待复习题';
  return <div className="row">
    {saved ? <>
      <span className="ok" role="status">{'已记入知识库 · ' + stateLabels[saved.state]}</span>
      <button className="btn sm" onClick={() => navigate('/practice', { state: practiseTopic(saved) })}>生成练习单</button>
    </> : <button disabled={busy} className="btn sm" aria-label={label + ' ' + entry.topic} onClick={() => void save()}>
      {entry.state === 'unknown' && !entry.note ? `记为生词 · ${entry.topic}` : busy ? '正在记录…' : label}
    </button>}
    {error && <span role="alert">没能记下来，请再试试。</span>}
  </div>;
};

// 记为待复习题: the receipt lives with the page (per question), so it survives leaving and returning.
// The one live region beside the controls announces who saved the question.
type ReviewProps = {
  entry: Knowledge; review: { id: string; n: number; figure?: ReadingFigure }; receipt?: ReadingMistake | null; onMistake: (m: ReadingMistake) => void;
  wait?: string; // figure.attach: a visual question's crop is still uploading (or failed): the save waits, never goes text-only
};

const useSaveReview = ({ entry, review, onMistake, wait = '' }: ReviewProps) => {
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState(false);
  const save = async () => {
    if (wait) return;
    setBusy(true); fail(false);
    try {
      const confirmed = confirmedReview(await post<ReviewResponse>('/api/read/review', review), review.id, review.n, entry.topic);
      if (confirmed) onMistake(confirmed); else fail(true);
    }
    catch { fail(true); }
    finally { setBusy(false); }
  };
  return { busy, error, save };
};

export const RememberReview = (props: ReviewProps) => {
  const { entry, receipt, wait = '' } = props;
  const { busy, error, save } = useSaveReview(props);
  const navigate = useNavigate();
  const label = receiptLabel(receipt);
  return <div className="row">
    <span className="receipt" role="status">
      {label && <><span className="ok">{label}</span>{receipt?.failCount ? <small className="receipt-count">（第 {receipt.failCount} 次）</small> : null}</>}
    </span>
    {receipt?.status === 'review'
      ? <button className="btn sm" onClick={() => navigate('/practice', { state: practiseTopic(entry) })}>生成练习单</button>
      : <button disabled={busy || Boolean(wait)} className="btn sm" aria-label={'记为待复习题 ' + entry.topic} onClick={() => void save()}>{busy ? '正在记录…' : '记为待复习题'}</button>}
    {wait && <span className="note figure-wait" role="status">{wait}</span>}
    {error && <span role="alert">没能记下来，请再试试。</span>}
  </div>;
};
