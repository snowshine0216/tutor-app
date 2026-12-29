import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ERROR_LABELS, type Subject } from '@tutor/shared';
import { getAttempts, getSummary, type AttemptRow, type LearnerSummary, type Page } from '../api';
import { Filters, Pager } from '../list/ListControls';
import { ATTEMPT_KEYS, attemptFields, historyParams, revealAddedParams, summaryParams, wouldHideAdded, type AddedInfo } from '../list/attempts';
import { pageOf, toSearch } from '../list/query';
import { useListQuery } from '../list/useListQuery';
import { History } from '../dashboard/History';
import { PracticeSelection } from '../dashboard/PracticeSelection';
import { deleteAttempts } from '../dashboard/AttemptEditor';
import { DashboardForms, type DashboardFormsHandle } from '../dashboard/DashboardForms';
import { canPickForPractice } from '../dashboard/selection';
import { WorksheetOptions } from '../knowledge/WorksheetOptions';
import { WorksheetDraftSync } from '../knowledge/WorksheetDraftSync';
import { applyRowSync, syncWorksheetDraft } from '../knowledge/draft-rows';
import type { WorksheetDraft } from '../knowledge/worksheet-photos';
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

const HiddenAddedNotice = ({ info, onReveal }: { info: AddedInfo; onReveal: (info: AddedInfo) => void }) => (
  <div className="added-hidden-notice" role="status">
    <span>已添加。现在的筛选里看不到它。</span>
    <button type="button" className="btn sm" onClick={() => onReveal(info)}>看看这道题</button>
  </div>
);

const KpiStrip = ({ s }: { s: LearnerSummary }) => {
  const kpis: Array<[string, string]> = [
    [String(s.total), '做过的题'], [s.accuracy === null ? '—' : pct(s.accuracy), '正确率'],
    [String(s.days14), '近 14 天学习天数'], [s.weakest ?? '—', '最需要练'],
  ];
  return <div className="kpis">{kpis.map(([v, l]) => <div key={l} className="kpi"><b className={v.length > 6 ? 'long' : undefined}>{v}</b><span>{l}</span></div>)}</div>;
};

const SkillPanel = ({ s, practise }: { s: LearnerSummary; practise: (subject: Subject, skill: string, knowledgeId?: number) => void }) => <div>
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
</div>;

// Parent dashboard (ported from the prototype's renderParent); filters and pages per D34.
export const Dashboard = () => {
  const list = useListQuery([...ATTEMPT_KEYS, 'knowledgeId'], { explainedPage: ['subject', 'from', 'to'] });
  const navigate = useNavigate();
  const [selected, setSelected] = useState<AttemptRow[]>([]);
  const [, _editSlot] = useState<AttemptRow | null>(null);
  const [revision, refresh] = useState(0);
  const [status, show] = useState('');
  const [busy, wait] = useState(false);
  const eligible = selected.filter(canPickForPractice);
  const [settings, configure] = useState(false);
  const canPractise = eligible.length <= 50 && new Set(eligible.map(r => r.subject)).size <= 1;
  const remove = async (rows: AttemptRow[]) => {
    if (busy || !rows.length || !window.confirm(`确定删除选中的 ${rows.length} 条答题记录？删除后统计会更新。`)) return;
    wait(true);
    try { await deleteAttempts(rows.map(r => r.id)); const ids = rows.map(r => r.id); formsRef.current?.pruneWorksheetDraft(ids); setSelected(s => s.filter(r => !ids.includes(r.id))); refresh(r => r + 1); show('已删除 ' + rows.length + ' 条记录'); }
    catch { show('删除失败，请刷新后重试。'); }
    finally { wait(false); }
  };
  const sq = summaryParams(list.query), hq = historyParams(list.query);
  const summary = useFetched<LearnerSummary>(() => getSummary(sq), toSearch(sq) + ":" + revision);
  const history = useFetched<Page<AttemptRow>>(() => getAttempts(hq), toSearch(hq) + ":" + revision);
  // Keep new hooks after summary/history so earlier hook slots stay stable (R363.25/32/34).
  const [formsRef] = useState<{ current: DashboardFormsHandle | null }>({ current: null });
  const [hiddenAdded, setHiddenAdded] = useState<AddedInfo | null>(null);
  const [restored, setRestored] = useState<WorksheetDraft | null>(null);
  const s = summary.value, h = history.value;
  useEffect(() => {
    if (h && pageOf(list.query) > Math.max(1, Math.ceil(h.total / h.size))) list.page(Math.max(1, Math.ceil(h.total / h.size)));
  }, [h, list.query.page]);
  const clearSelection = () => { setRestored(null); formsRef.current?.clearWorksheetDraft(); configure(false); setSelected([]); };
  const onAdded = (info: AddedInfo) => {
    refresh(r => r + 1);
    const hide = wouldHideAdded(list.query, info);
    setHiddenAdded(hide ? info : null); show(hide ? '' : '已添加');
  };
  const allSelected = Boolean(h?.rows.length && h.rows.every(r => selected.some(s => s.id === r.id)));
  const togglePage = () => { if (!h) return; setRestored(null); const rest = selected.filter(s => !h.rows.some(r => r.id === s.id)); setSelected(allSelected ? rest : [...rest, ...h.rows]); };
  const toggle = (row: AttemptRow) => { setRestored(null); setSelected(rows => rows.some(r => r.id === row.id) ? rows.filter(r => r.id !== row.id) : [...rows, row]); };
  const head = <h2>学习情况</h2>;
  const practise = (subject: Subject, skill: string, knowledgeId?: number) => navigate('/practice', { state: { subject, skill: skill.trim().slice(0, 80), knowledgeId } });
  const loadError = summary.failed || history.failed;
  return (
    <section className="card dash">
      <WorksheetDraftSync revision={revision} onRestore={(d) => { setSelected(d.selected); setRestored(d); configure(true); }} onSync={(ids, updated) => { const gone = new Set(ids); setSelected(s => applyRowSync(s, gone, updated)); setRestored(r => (r ? syncWorksheetDraft(r, gone, updated) : r)); }} />
      {head}
      {loadError && <p className="bad" role="alert">连不上后端</p>}
      {!loadError && !s && <p className="note">加载中…</p>}
      {s && <Filters fields={attemptFields(s.historySkills, list.query.skill)} query={list.query} onChange={list.change} onClear={list.clear} />}
      {s && <PracticeSelection selected={eligible} valid={canPractise} clear={clearSelection} practise={() => configure(true)} />}
      {s && (settings || Boolean(restored)) && canPractise && (eligible.length > 0 || Boolean(restored)) && <WorksheetOptions mistakes={eligible} allDeleted={restored ? restored.selected.length === 0 : false} close={() => { setRestored(null); formsRef.current?.clearWorksheetDraft(); configure(false); }} />}
      <p role="status">{status}</p>
      {hiddenAdded && <HiddenAddedNotice info={hiddenAdded} onReveal={(info) => { list.replace(revealAddedParams(info)); setHiddenAdded(null); }} />}
      <DashboardForms ref={formsRef} refresh={() => refresh(r => r + 1)} show={show} onAdded={onAdded} onEdited={() => { setRestored(null); configure(false); setSelected([]); refresh(r => r + 1); show('已保存修改'); }} clearHiddenAdded={() => setHiddenAdded(null)} />
      {s && !loadError && <><KpiStrip s={s} />
      <div className="grid2">
        <SkillPanel s={s} practise={practise} />
        <div>
          <h3>答题记录</h3>
          <button type="button" className="btn sm add-q-btn" onClick={() => formsRef.current?.openAdd()}>＋ 添加题目</button>
          {list.query.knowledgeId && <button className="btn sm" onClick={() => list.change('knowledgeId', '')}>取消知识库关联筛选</button>}
          {h && <div className="history-management">
            <label><input type="checkbox" aria-label="全选本页" checked={allSelected} onChange={togglePage} /> 全选本页</label>
            <span>已选 {selected.length} 条记录</span>
            <button className="btn sm" disabled={busy || !selected.length} onClick={() => void remove(selected)}>批量删除</button>
            {selected.length > 0 && !eligible.length && <button className="btn sm" onClick={clearSelection}>清空选择</button>}
          </div>}
          {h && h.rows.length ? <History refresh={() => refresh(r => r + 1)} rows={h.rows} selected={selected}
            toggle={toggle} edit={(row) => formsRef.current?.openEdit(row)} remove={row => void remove([row])} /> : <p className="note">没有符合条件的记录。</p>}
          {h && <Pager page={pageOf(list.query)} size={h.size} total={h.total} onPage={list.page} />}
          <ExplainedQuestions key={toSearch(sq)} filters={sq} page={pageOf(list.query, 'explainedPage')} onPage={n => list.page(n, 'explainedPage')} onDeleted={() => refresh(r => r + 1)} />
        </div>
      </div></>}
    </section>
  );
};
