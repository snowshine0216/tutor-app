// Preview + correction for one visual question: the staged crop beside the question, 调整配图 to nudge it, 补充配图 to attach
// one when it is missing or uncertain (choose a region or upload). A known visual question is never shown as complete without it.
import { useState } from 'react';
import type { FigureRegion } from '@tutor/shared';
import { nudgeRegion, type Nudge } from './crop';
import type { Slot } from './binding';

const DEFAULT_REGION: FigureRegion = { x: 0.1, y: 0.2, w: 0.8, h: 0.4 };
const NUDGES: [Nudge, string][] = [['left', '← 左'], ['right', '右 →'], ['up', '↑ 上'], ['down', '下 ↓'], ['grow', '放大'], ['shrink', '缩小']];

const STATUS = {
  proposed: '配图保存中…', staging: '配图保存中…', staged: '', failed: '配图没能保存，请重试或补充配图。',
  missing: '配图缺失 · 请补充配图',
} as const;

type Props = { slot: Slot; onStage: (region: FigureRegion) => void; onUpload: (file: File) => void; onMissing: () => void };

export const FigureCard = ({ slot, onStage, onUpload, onMissing }: Props) => {
  const [adjusting, setAdjusting] = useState(false);
  const region = slot.region ?? DEFAULT_REGION;
  const busy = slot.status === 'staging' || slot.status === 'proposed';
  const gap = slot.status === 'missing' || slot.status === 'failed';
  const label = slot.n === undefined ? '这道题' : `第 ${slot.n} 题${slot.part}`; // the printed number is display only
  return <div className={`figure-card ${slot.status}`} data-figure={`${slot.n ?? ''}${slot.part}`}>
    {slot.preview && <img className="figure-preview" src={slot.preview} alt={`${label}的配图`} />}
    <div className="figure-state" role="status">{STATUS[slot.status]}</div>
    <div className="row">
      {slot.region && !busy && <button type="button" className="btn sm" aria-pressed={adjusting} onClick={() => setAdjusting(!adjusting)}>调整配图</button>}
      {gap && <>
        <label className="btn sm">补充配图
          <input className="sr" type="file" accept="image/*" aria-label={`补充${label}的配图`}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onUpload(f); }} />
        </label>
        <button type="button" className="btn sm" onClick={() => { setAdjusting(true); onStage(region); }}>从照片选取</button>
      </>}
      {slot.status === 'failed' && <>
        <button type="button" className="btn sm" onClick={() => onStage(region)}>重试</button>
        <button type="button" className="btn sm" onClick={onMissing}>先不放配图</button>
      </>}
    </div>
    {adjusting && !busy && slot.region && <div className="row figure-nudge" role="group" aria-label="调整配图位置">
      {NUDGES.map(([op, label]) => <button key={op} type="button" className="btn sm" onClick={() => onStage(nudgeRegion(region, op))}>{label}</button>)}
    </div>}
  </div>;
};
