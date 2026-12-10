import type { TraceRow } from '../api';
import { fmtCost, fmtSec } from '../lab/view';
import { purposeLabel, tokensText, traceTime } from './view';

export const TraceList = ({ rows, fx, selected, onPick }: { rows: TraceRow[]; fx: number; selected: number | null; onPick: (id: number) => void }) => (
  <div className="tablewrap">
    <table className="grid trace-list">
      <thead><tr><th>时间</th><th>用途</th><th>模型</th><th>tokens</th><th>用时</th><th>费用</th><th /></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className={r.id === selected ? 'on' : ''} onClick={() => onPick(r.id)} tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter') onPick(r.id); }} aria-selected={r.id === selected}>
            <td>{traceTime(r.ts)}</td>
            <td>{purposeLabel(r.purpose)}{r.imageCount > 0 && ' 📷'}</td>
            <td>{r.model}{r.effort && <small> · {r.effort}</small>}</td>
            <td>{r.kind === 'brain' ? tokensText(r) : '—'}</td>
            <td>{r.latencyMs ? fmtSec(r.latencyMs) : '—'}</td>
            <td>{fmtCost(r.cost, r.currency, fx)}</td>
            <td>{r.ok ? '✓' : <span className="bad-text" title={r.error}>✗</span>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
