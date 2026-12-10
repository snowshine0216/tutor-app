import { SUBJECT_LABELS } from '@tutor/shared';
import type { Fixture, ModelInfo, Stat } from '../api';
import { EFFORT_ZH } from './LabTables';
import { fmtCost, fmtPct, fmtSec } from './view';

type Props = {
  fixtures: Fixture[]; stats: Stat[]; models: readonly ModelInfo[]; fx: number; busy: boolean;
  onRun: (id: string) => void; onDelete: (id: string) => void;
};

const label = (models: readonly ModelInfo[], model: string) => models.find((m) => m.model === model)?.label ?? model;
const day = (ts: number) => new Date(ts).toLocaleDateString('zh-CN');

export const Fixtures = ({ fixtures, stats, models, fx, busy, onRun, onDelete }: Props) => (
  <>
    <h3>标准答案（{fixtures.length}）</h3>
    {!fixtures.length && <p className="note">还没有。识别一张照片后，在结果下面保存标准答案。</p>}
    <ul className="fixtures">
      {fixtures.map((f) => (
        <li key={f.id} className="row">
          <span>{day(f.ts)} · {SUBJECT_LABELS[f.subject]?.[0] ?? f.subject} · {f.truth.length} 题{f.note ? ` · ${f.note}` : ''}</span>
          <button className="btn sm" disabled={busy} onClick={() => onRun(f.id)}>用所选模型再测</button>
          <button className="btn sm" disabled={busy} onClick={() => onDelete(f.id)}>删除</button>
        </li>
      ))}
    </ul>
    {stats.length > 0 && (
      <>
        <h3>准确率汇总（只算有标准答案的测试）</h3>
        <div className="scroll">
          <table className="grid">
            <thead><tr><th>模型</th><th>次数</th><th>准确率</th><th>平均用时</th><th>平均费用</th></tr></thead>
            <tbody>
              {stats.map((s) => (
                <tr key={`${s.model}-${s.effort}`}>
                  <th scope="row">{label(models, s.model)} · {EFFORT_ZH[s.effort]}</th>
                  <td>{s.runs}{s.failed ? `（失败 ${s.failed}）` : ''}</td>
                  <td><b>{fmtPct(s.accuracy)}</b></td>
                  <td>{fmtSec(s.latencyMs)}</td>
                  <td>{fmtCost(s.cost, s.currency, fx)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    )}
  </>
);
