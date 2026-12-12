import { needsConfirm, type GradedItem } from '@tutor/shared';
import type { LabColumn, ModelInfo } from '../api';
import { fmtCost, fmtPct, fmtSec, itemRows } from './view';

export const EFFORT_ZH = { off: '不思考', low: '思考·低', medium: '思考·中', high: '思考·高' } as const;
const ERROR_ZH: Record<string, string> = {
  provider_unavailable: '没有设置密钥', provider_error: '模型调用失败', unreadable: '回复无法解析', no_items: '没找到题目',
};

export const colName = (c: LabColumn, models: readonly ModelInfo[]) =>
  `${models.find((m) => m.id === c.provider)?.label ?? c.provider} · ${EFFORT_ZH[c.effort]}`;

const unsureCount = (c: LabColumn) => (c.ok ? c.items.filter(needsConfirm).length : 0);

export const Summary = ({ cols, models, fx }: { cols: LabColumn[]; models: readonly ModelInfo[]; fx: number }) => (
  <div className="scroll">
    <table className="grid">
      <thead><tr><th>模型</th><th>结果</th>{cols.some((c) => c.score) && <th>准确率</th>}<th>用时</th><th>Token 入 / 出（思考）</th><th>费用</th></tr></thead>
      <tbody>
        {cols.map((c, i) => (
          <tr key={i}>
            <th scope="row">{colName(c, models)}</th>
            <td>{c.ok ? `${c.items.length} 题，${unsureCount(c)} 题需确认` : <span className="bad">{ERROR_ZH[c.code] ?? c.code}{c.missing ? `（.env 里设置 ${c.missing}）` : ''}</span>}</td>
            {c.score && <td><b>{fmtPct(c.score.accuracy)}</b>（{c.score.correct}/{c.score.total}）</td>}
            <td>{fmtSec(c.latencyMs)}</td>
            <td>{c.inputTokens} / {c.outputTokens}{c.reasoningTokens ? `（${c.reasoningTokens}）` : ''}</td>
            <td>{fmtCost(c.cost, c.currency, fx)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const Cell = ({ it, wrong }: { it: Partial<GradedItem> | null; wrong?: boolean }) => {
  if (!it) return <td className="none">—</td>;
  const unsure = needsConfirm(it);
  return (
    <td className={wrong ? 'misread' : undefined}>
      <div className="q">{it.question}</div>
      <div className="read">
        <span className={unsure ? 'conf unsure' : 'conf'} title="识别把握">{Math.round((it.read_confidence ?? 0) * 100)}%</span>
        读作 <b>{it.student_answer || '（空）'}</b>
        <span className={it.is_correct ? 'ok' : 'bad'}>{it.is_correct ? ' ✓' : ` ✗ ${it.correct_answer ?? ''}`}</span>
        {it.calcFixed && <span title="计算器改判过模型的结论"> 🧮</span>}
      </div>
    </td>
  );
};

// By item key, so each step of a word problem has its own standard answer and mark (T51b).
const scoreOf = (c: LabColumn, key: string) => c.score?.items.find((s) => s.key === key);

export const Items = ({ cols, models, disagree }: { cols: LabColumn[]; models: readonly ModelInfo[]; disagree: number[] }) => {
  const truthCol = cols.find((c) => c.score);
  return (
  <div className="scroll">
    <table className="grid items">
      <thead><tr><th>#</th>{truthCol && <th>标准答案</th>}{cols.map((c, i) => <th key={i}>{colName(c, models)}</th>)}</tr></thead>
      <tbody>
        {itemRows(cols).map((r) => (
          <tr key={r.key} className={disagree.includes(r.n) ? 'dis' : undefined}>
            <th scope="row">{r.n}{r.part && <span className="part-tag">{r.part}</span>}{disagree.includes(r.n) && <div className="tag">不一致</div>}</th>
            {truthCol && <td><b>{scoreOf(truthCol, r.key)?.expected ?? '—'}</b></td>}
            {r.cells.map((it, i) => <Cell key={i} it={it} wrong={scoreOf(cols[i], r.key)?.ok === false} />)}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
  );
};
