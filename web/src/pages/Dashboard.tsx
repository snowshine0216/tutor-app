import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { ERROR_LABELS, type Subject } from '@tutor/shared';
import { getSummary, type LearnerSummary } from '../api';

const pct = (p: number) => `${Math.round(p * 100)}%`;

// Parent dashboard (ported from the prototype's renderParent).
export const Dashboard = () => {
  const [s, setS] = useState<LearnerSummary | null>(null);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  useEffect(() => { getSummary().then(setS).catch(() => setError('连不上后端')); }, []);

  if (error) return <section className="card"><h2>学习情况</h2><p className="bad">{error}</p></section>;
  if (!s) return <section className="card"><h2>学习情况</h2><p className="note">加载中…</p></section>;
  if (!s.total) return <section className="card"><h2>学习情况</h2><p className="note">还没有记录。检查一次作业或做一组练习后，这里会显示真实的学习情况。</p></section>;

  const practise = (subject: Subject, skill: string) => navigate('/practice', { state: { subject, skill } });
  const kpis: Array<[string, string]> = [
    [String(s.total), '做过的题'], [s.accuracy === null ? '—' : pct(s.accuracy), '正确率'],
    [String(s.days14), '近 14 天学习天数'], [s.weakest ?? '—', '最需要练'],
  ];

  return (
    <section className="card dash">
      <h2>学习情况</h2>
      <div className="kpis">
        {kpis.map(([v, l]) => <div key={l} className="kpi"><b className={v.length > 6 ? 'long' : undefined}>{v}</b><span>{l}</span></div>)}
      </div>
      <div className="grid2">
        <div>
          <h3>各知识点正确率（最弱的在上面）</h3>
          {s.bySkill.map((r) => (
            <div key={r.skill} className={r.p < 0.75 ? 'sk weak' : 'sk'}>
              <span>{r.skill}</span>
              <span className="tr"><i style={{ width: pct(r.p) }} /></span>
              <span className="v">{pct(r.p)} · {r.n} 题
                {s.reviewFirst.some((x) => x.skill === r.skill) && <button className="btn sm" onClick={() => practise(r.subject, r.skill)}>练一练</button>}
              </span>
            </div>
          ))}
        </div>
        <div>
          <h3>常见错误</h3>
          <div className="row">{s.errors.length ? s.errors.map((e) => <span key={e.err} className="chip">{ERROR_LABELS[e.err]?.[0] ?? e.err} × {e.count}</span>) : '—'}</div>
          <h3>最近错题</h3>
          {s.recentMistakes.length ? s.recentMistakes.map((m, i) => (
            <div key={i} className="mist"><b>{m.question}</b>
              <div className="mist-ans"><span className="was">✗ 她写的 {m.student || '空着'}</span><span className="should">✓ 应该是 {m.correct}</span></div>
              <div className="note">{m.day} · {m.skill}</div></div>
          )) : '—'}
        </div>
      </div>
    </section>
  );
};
