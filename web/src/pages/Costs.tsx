import { useEffect, useState } from 'react';
import { getUsageSummary, type Keyed, type Period, type TraceRow, type UsageSummary } from '../api';
import { Filters, Pager } from '../list/ListControls';
import { pageOf } from '../list/query';
import { useCalls } from '../list/useCalls';
import { Bars } from '../components/Bars';
import { fillDays, PURPOSE_ZH } from '../costs/view';
import { fmtCost, fmtSec } from '../lab/view';

const PERIOD_ZH: Record<Period, string> = { today: '今天', '7d': '最近 7 天', month: '本月' };
const both = (s: { usd: number; cny: number }) => `¥${s.cny.toFixed(4)} · $${s.usd.toFixed(5)}`;

const Breakdown = ({ title, rows, label }: { title: string; rows: Keyed[]; label: (k: string) => string }) => (
  <div>
    <h3>{title}</h3>
    {rows.length ? (
      <table className="grid"><tbody>
        {rows.map((r) => <tr key={r.key}><th scope="row">{label(r.key)}</th><td>{r.calls} 次</td><td>{both(r)}</td></tr>)}
      </tbody></table>
    ) : <p className="note">没有记录</p>}
  </div>
);

const tokens = (r: TraceRow) => r.kind === 'video' ? '—' : r.kind === 'voice'
  ? `音频 ${r.inputAudioTokens ?? 0} / ${r.outputAudioTokens ?? 0}`
  : `${r.inputTokens ?? 0} / ${r.outputTokens ?? 0}${r.reasoningTokens ? `（${r.reasoningTokens}）` : ''}`;

const Recent = ({ rows, fx }: { rows: TraceRow[]; fx: number }) => (
  <div className="scroll">
    <table className="grid">
      <thead><tr><th>时间</th><th>用途</th><th>模型</th><th>Token 入 / 出（思考）</th><th>用时</th><th>费用</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className={r.ok ? undefined : 'failed'}>
            <td>{new Date(r.ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
            <td>{PURPOSE_ZH[r.purpose] ?? r.purpose}{r.ok ? '' : ' ✗'}</td>
            <td>{r.model}{r.effort ? ` · ${r.effort}` : ''}</td>
            <td>{tokens(r)}</td>
            <td>{r.latencyMs ? fmtSec(r.latencyMs) : '—'}</td>
            <td>{fmtCost(r.cost, r.currency, fx)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const Costs = () => {
  const [period, setPeriod] = useState<Period>('today');
  const [sum, setSum] = useState<UsageSummary | null>(null);
  const calls = useCalls();
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true; // a slower answer for the previous tab must not overwrite this one
    getUsageSummary(period)
      .then((s) => { if (current) { setSum(s); setError(''); } })
      .catch(() => { if (current) setError('连不上后端'); });
    return () => { current = false; };
  }, [period]);

  return (
    <section className="card costs">
      <h2>费用</h2>
      <div className="row" role="tablist">
        {(Object.keys(PERIOD_ZH) as Period[]).map((p) => (
          <button key={p} role="tab" aria-selected={p === period} className={p === period ? 'btn sm pri' : 'btn sm'} onClick={() => setPeriod(p)}>{PERIOD_ZH[p]}</button>
        ))}
      </div>
      {error && <p className="bad">{error}</p>}
      {sum && (
        <>
          {sum.budget.over && <p className="banner" role="alert">本月已花 ¥{sum.budget.monthCny.toFixed(2)}，超过了预算 ¥{sum.budget.limitCny}。</p>}
          <div className="stats">
            <div className="stat"><div className="k">孩子使用</div><div className="v">¥{sum.child.cny.toFixed(2)}</div><div className="note">{both(sum.child)} · {sum.child.calls} 次</div></div>
            <div className="stat"><div className="k">每张作业</div><div className="v">¥{sum.perWorksheet.cny.toFixed(3)}</div><div className="note">{sum.perWorksheet.worksheets} 张的平均</div></div>
            <div className="stat"><div className="k">识别测试（另计）</div><div className="v">¥{sum.lab.cny.toFixed(2)}</div><div className="note">{both(sum.lab)} · {sum.lab.calls} 次</div></div>
          </div>
          <p className="note">汇率 1 美元 = {sum.fx} 元（在设置里改）。语音每分钟费用会在语音功能上线后显示。</p>
          <h3>每天（孩子使用）</h3>
          <Bars days={fillDays(sum.since, new Date(), sum.byDay)} />
          <div className="two">
            <Breakdown title="按模型" rows={sum.byModel} label={(k) => k} />
            <Breakdown title="按用途" rows={sum.byPurpose} label={(k) => PURPOSE_ZH[k] ?? k} />
          </div>
        </>
      )}
      <h3>调用明细</h3>
      <Filters fields={calls.fields} query={calls.query} onChange={calls.change} onClear={calls.clear} />
      {calls.error && <p className="bad">{calls.error}</p>}
      {calls.data.rows.length ? <Recent rows={calls.data.rows} fx={sum?.fx ?? 7.1} /> : <p className="note">没有符合条件的调用记录。</p>}
      <Pager page={pageOf(calls.query)} size={calls.data.size} total={calls.data.total} onPage={calls.page} />
    </section>
  );
};
