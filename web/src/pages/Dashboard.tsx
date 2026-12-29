import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ERROR_LABELS, type Subject } from '@tutor/shared';
import { getAttempts, getSummary, type AttemptRow, type LearnerSummary, type Page } from '../api';
import { Filters, Pager } from '../list/ListControls';
import { ATTEMPT_KEYS, attemptFields, historyParams, summaryParams } from '../list/attempts';
import { pageOf, toSearch } from '../list/query';
import { useListQuery } from '../list/useListQuery';
import { History } from '../dashboard/History';
import { PracticeSelection } from '../dashboard/PracticeSelection';
import { AttemptEditor, deleteAttempts } from '../dashboard/AttemptEditor';
import { editorAfterSave } from '../dashboard/editor-after-save';
import { WorksheetOptions } from '../knowledge/WorksheetOptions';
import { ExplainedQuestions } from '../dashboard/ExplainedQuestions';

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
  const list = useListQuery([...ATTEMPT_KEYS, 'knowledgeId'], { explainedPage: ['subject', 'from', 'to'] });
  const navigate = useNavigate();
  const [selected, setSelected] = useState<AttemptRow[]>([]);
  const [editing, edit] = useState<AttemptRow | null>(null);
  const [revision, refresh] = useState(0);
  const [status, show] = useState('');
  const [busy, wait] = useState(false);
  const eligible = selected.filter(r => !r.right);
  const [settings, configure] = useState(false);
  const canPractise = eligible.length <= 50 && new Set(eligible.map(r => r.subject)).size <= 1;
  useEffect(() => configure(false), [selected]);
  const remove = async (rows: AttemptRow[]) => {
    if (busy || !rows.length || !window.confirm(`确定删除选中的 ${rows.length} 条答题记录？删除后统计会更新。`)) return;
    wait(true);
    try { await deleteAttempts(rows.map(r => r.id)); setSelected(s => s.filter(r => !rows.some(x => x.id === r.id))); refresh(r => r + 1); show('已删除 ' + rows.length + ' 条记录'); }
    catch { show('删除失败，请刷新后重试。'); }
    finally { wait(false); }
  };
  const sq = summaryParams(list.query), hq = historyParams(list.query);
  const summary = useFetched<LearnerSummary>(() => getSummary(sq), toSearch(sq) + ":" + revision);
  const history = useFetched<Page<AttemptRow>>(() => getAttempts(hq), toSearch(hq) + ":" + revision);
  const s = summary.value, h = history.value;
  useEffect(() => {
    if (h && pageOf(list.query) > Math.max(1, Math.ceil(h.total / h.size))) list.page(Math.max(1, Math.ceil(h.total / h.size)));
  }, [h, list.query.page]);
  const allSelected = Boolean(h?.rows.length && h.rows.every(r => selected.some(s => s.id === r.id)));
  const togglePage = () => {
    if (!h) return;
    const rest = selected.filter(s => !h.rows.some(r => r.id === s.id));
    setSelected(allSelected ? rest : [...rest, ...h.rows]);
  };
  const toggle = (row: AttemptRow) => setSelected(rows =>
    rows.some(r => r.id === row.id) ? rows.filter(r => r.id !== row.id) : [...rows, row]);
  const error = summary.failed || history.failed ? '连不上后端' : '';

  const head = <h2>学习情况</h2>;
  if (error) return <section className="card">{head}<p className="bad">{error}</p></section>;
  if (!s) return <section className="card">{head}<p className="note">加载中…</p></section>;

  const practise = (subject: Subject, skill: string, knowledgeId?: number) => navigate('/practice', { state: { subject, skill: skill.trim().slice(0, 80), knowledgeId } });
  const kpis: Array<[string, string]> = [
    [String(s.total), '做过的题'], [s.accuracy === null ? '—' : pct(s.accuracy), '正确率'],
    [String(s.days14), '近 14 天学习天数'], [s.weakest ?? '—', '最需要练'],
  ];

  return (
    <section className="card dash">
      {head}
      <Filters fields={attemptFields(s.historySkills, list.query.skill)} query={list.query} onChange={list.change} onClear={list.clear} />
      <PracticeSelection selected={eligible} valid={canPractise} clear={() => setSelected([])} practise={() => configure(true)} />
      {settings && canPractise && eligible.length > 0 &&
        <WorksheetOptions mistakes={eligible} close={() => configure(false)} />}
      <p role="status">{status}</p>
      {editing && <AttemptEditor key={editing.id} row={editing} close={() => edit(null)} refresh={() => refresh(r => r + 1)} saved={() => { const savedId = editing.id; edit(current => editorAfterSave(current, savedId)); setSelected([]); refresh(r => r + 1); show('已保存修改'); }} />}
      <div className="kpis">
        {kpis.map(([v, l]) => <div key={l} className="kpi"><b className={v.length > 6 ? 'long' : undefined}>{v}</b><span>{l}</span></div>)}
      </div>
      <div className="grid2">
        <div>
          <h3>各知识点正确率（最弱的在上面）</h3>
          {s.bySkill.length ? s.bySkill.map((r) => (
            <div key={r.knowledgeId ?? r.subject + ':' + r.skill} className={r.p < 0.75 ? 'sk weak' : 'sk'}>
              <span>{r.knowledgeId ? <Link to={'/parent/knowledge?id=' + r.knowledgeId + '#review'}>{r.skill}</Link> : r.skill}</span>
              <span className="tr"><i style={{ width: pct(r.p) }} /></span>
              <span className="v">{pct(r.p)} · {r.n} 题
                {s.reviewFirst.some((x) => x.knowledgeId === r.knowledgeId && x.subject === r.subject && x.skill === r.skill) && <button className="btn sm" onClick={() => practise(r.subject, r.skill, r.knowledgeId)}>练一练</button>}
              </span>
            </div>
          )) : '—'}
          <h3>常见错误</h3>
          <div className="row">{s.errors.length ? s.errors.map((e) => <span key={e.err} className="chip">{ERROR_LABELS[e.err]?.[0] ?? e.err} × {e.count}</span>) : '—'}</div>
        </div>
        <div>
          <h3>答题记录</h3>
          {list.query.knowledgeId && <button className="btn sm" onClick={() => list.change('knowledgeId', '')}>取消知识库关联筛选</button>}
          {h && <div className="history-management">
            <label><input type="checkbox" aria-label="全选本页" checked={allSelected} onChange={togglePage} /> 全选本页</label>
            <span>已选 {selected.length} 条记录</span>
            <button className="btn sm" disabled={busy || !selected.length} onClick={() => void remove(selected)}>批量删除</button>
            {selected.length > 0 && !eligible.length && <button className="btn sm" onClick={() => setSelected([])}>清空选择</button>}
          </div>}
          {h && h.rows.length ? <History refresh={() => refresh(r => r + 1)} rows={h.rows} selected={selected}
            toggle={toggle} edit={edit} remove={row => void remove([row])} /> : <p className="note">没有符合条件的记录。</p>}
          {h && <Pager page={pageOf(list.query)} size={h.size} total={h.total} onPage={list.page} />}
          <ExplainedQuestions key={toSearch(sq)} filters={sq} page={pageOf(list.query, 'explainedPage')} onPage={n => list.page(n, 'explainedPage')} onDeleted={() => refresh(r => r + 1)} />
        </div>
      </div>
    </section>
  );
};
