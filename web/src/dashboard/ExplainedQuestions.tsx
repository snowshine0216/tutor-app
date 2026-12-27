import { useEffect, useEffectEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { SUBJECT_LABELS } from '@tutor/shared';
import type { Page } from '../api';
import { Pager } from '../list/ListControls';
import { pageCount, type Query } from '../list/query';
import { practiseTopic } from '../reading/knowledge';
import { ExplainCount } from './ExplainCount';
import { deleteExplained, getExplained, type ExplainedQuestion } from './explained-api';

type Props = { filters: Query; page: number; onPage: (n: number) => void; onDeleted: () => void };
type ListProps = { data: Page<ExplainedQuestion>; busy: boolean; onPage: (n: number) => void; onRemove: (id: number) => void };

export const explanationPractice = ({ question, subject }: ExplainedQuestion) =>
  practiseTopic({ subject, topic: question, note: '', state: 'review' });

export const ExplainedList = ({ data, busy, onPage, onRemove }: ListProps) => {
  const navigate = useNavigate();
  if (!data.total) return <p className="note">还没有听过讲解的题。</p>;
  return <>
    {data.rows.map(row => <article key={row.id}>
      <b>{row.question}</b>
      <ExplainCount count={row.count} />
      <div className="note">{SUBJECT_LABELS[row.subject][0]} · {row.day}</div>
      <div className="row">
        <button className="btn sm" onClick={() => navigate('/practice', { state: explanationPractice(row) })}>生成练习单</button>
        <button className="btn sm" disabled={busy} onClick={() => onRemove(row.id)}>删除</button>
      </div>
    </article>)}
    {data.total > data.size && <Pager page={data.page} size={data.size} total={data.total} onPage={onPage} />}
  </>;
};

const useExplainedPage = (filters: Query, page: number, go: Props['onPage']) => {
  const [revision, refresh] = useState(0);
  const [data, show] = useState<Page<ExplainedQuestion>>();
  const [failed, fail] = useState(false);
  const clamp = useEffectEvent(go);
  useEffect(() => {
    let active = true;
    const accept = (result: Page<ExplainedQuestion>) => {
      if (!active) return;
      const last = pageCount(result.total, result.size);
      if (page > last) { clamp(last); return; }
      fail(false);
      show(result);
    };
    getExplained(filters, page).then(accept).catch(() => active && fail(true));
    return () => { active = false; };
  }, [page, revision]); // The parent keys this section by its filters.
  return { data, failed, refresh: () => refresh(n => n + 1) };
};

const useRemove = (refresh: () => void, onDeleted: () => void) => {
  const [busy, wait] = useState(false);
  const [failed, fail] = useState(false);
  const remove = async (id: number) => {
    if (busy || !window.confirm('确定删除这道听过讲解的题？')) return;
    wait(true);
    fail(false);
    try { await deleteExplained(id); refresh(); onDeleted(); }
    catch { fail(true); }
    finally { wait(false); }
  };
  return { busy, failed, remove };
};

export const ExplainedQuestions = ({ filters, page, onPage, onDeleted }: Props) => {
  const list = useExplainedPage(filters, page, onPage);
  const removal = useRemove(list.refresh, onDeleted);
  return <section className="explained-questions" aria-labelledby="explained-heading">
    <h3 id="explained-heading">听过讲解的题</h3>
    {list.failed && <p role="alert">连不上后端</p>}
    {removal.failed && <p role="alert">删除失败，请刷新后重试。</p>}
    {list.data && <ExplainedList data={list.data} busy={removal.busy} onPage={onPage} onRemove={removal.remove} />}
  </section>;
};
