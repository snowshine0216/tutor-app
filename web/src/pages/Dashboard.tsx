import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { ERROR_LABELS, type Subject } from '@tutor/shared';
import { getAttempts, getSummary, type AttemptRow, type LearnerSummary, type Page } from '../api';
import { Filters, Pager } from '../list/ListControls';
import { ATTEMPT_KEYS, attemptFields, historyParams, summaryParams } from '../list/attempts';
import { pageOf, toSearch } from '../list/query';
import { useListQuery } from '../list/useListQuery';
import { History } from '../dashboard/History';
import { PracticeSelection } from '../dashboard/PracticeSelection';
import { practiceForSelection, toggleMistake } from '../dashboard/selection';

const pct = (p: number) => `${Math.round(p * 100)}%`;

// Re-fetches when its query string changes; a slower older answer never overwrites a newer one, and a good
// answer clears an earlier failure.
const useFetched = <T,>(load: () => Promise<T>, key: string) => {
  const [state, setState] = useState<{ value: T | null; failed: boolean }>({ value: null, failed: false });
  useEffect(() => {
    let current = true;
    load().then((value) => { if (current) setState({ value, failed: false }); })
      .catch(() => { if (current) setState((s) => ({ ...s, failed: true })); });
    return () => { current = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
};

// Parent dashboard (ported from the prototype's renderParent); filters and pages per D34.
export const Dashboard = () => {
  const list = useListQuery(ATTEMPT_KEYS);
  const navigate = useNavigate();
  const [selected, setSelected] = useState<AttemptRow[]>([]);
  const sq = summaryParams(list.query), hq = historyParams(list.query);
  const summary = useFetched<LearnerSummary>(() => getSummary(sq), toSearch(sq));
  const history = useFetched<Page<AttemptRow>>(() => getAttempts(hq), toSearch(hq));
  const s = summary.value, h = history.value;
  const error = summary.failed || history.failed ? '连不上后端' : '';

  const head = <h2>学习情况</h2>;
  if (error) return <section className="card">{head}<p className="bad">{error}</p></section>;
  if (!s) return <section className="card">{head}<p className="note">加载中…</p></section>;
  if (!s.total && !Object.keys(list.query).length) return <section className="card">{head}<p className="note">还没有记录。检查一次作业或做一组练习后，这里会显示真实的学习情况。</p></section>;

  const practise = (subject: Subject, skill: string) => navigate('/practice', { state: { subject, skill } });
  const kpis: Array<[string, string]> = [
    [String(s.total), '做过的题'], [s.accuracy === null ? '—' : pct(s.accuracy), '正确率'],
    [String(s.days14), '近 14 天学习天数'], [s.weakest ?? '—', '最需要练'],
  ];

  return (
    <section className="card dash">
      {head}
      <Filters fields={attemptFields(s.bySkill.map((r) => r.skill), list.query.skill)} query={list.query} onChange={list.change} onClear={list.clear} />
      <PracticeSelection selected={selected} clear={() => setSelected([])} practise={() => {
        const source = practiceForSelection(selected);
        if (source) navigate('/practice', { state: source });
      }} />
      <div className="kpis">
        {kpis.map(([v, l]) => <div key={l} className="kpi"><b className={v.length > 6 ? 'long' : undefined}>{v}</b><span>{l}</span></div>)}
      </div>
      <div className="grid2">
        <div>
          <h3>各知识点正确率（最弱的在上面）</h3>
          {s.bySkill.length ? s.bySkill.map((r) => (
            <div key={r.skill} className={r.p < 0.75 ? 'sk weak' : 'sk'}>
              <span>{r.skill}</span>
              <span className="tr"><i style={{ width: pct(r.p) }} /></span>
              <span className="v">{pct(r.p)} · {r.n} 题
                {s.reviewFirst.some((x) => x.skill === r.skill) && <button className="btn sm" onClick={() => practise(r.subject, r.skill)}>练一练</button>}
              </span>
            </div>
          )) : '—'}
          <h3>常见错误</h3>
          <div className="row">{s.errors.length ? s.errors.map((e) => <span key={e.err} className="chip">{ERROR_LABELS[e.err]?.[0] ?? e.err} × {e.count}</span>) : '—'}</div>
        </div>
        <div>
          <h3>答题记录</h3>
          {h && h.rows.length ? <History rows={h.rows} selected={selected} toggle={(row) => setSelected((rows) => toggleMistake(rows, row))} /> : <p className="note">没有符合条件的记录。</p>}
          {h && <Pager page={pageOf(list.query)} size={h.size} total={h.total} onPage={list.page} />}
        </div>
      </div>
    </section>
  );
};
