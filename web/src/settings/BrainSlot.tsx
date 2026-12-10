import { useState } from 'react';
import { ApiError, pingModel, type ModelInfo } from '../api';
import { EFFORT_ZH } from '../lab/LabTables';
import type { Choice, Effort, Provider } from '../lab/view';
import { pingText } from './form';

const pingError = (e: unknown) => {
  if (!(e instanceof ApiError)) return '✗ 连不上后端';
  if (e.body.missing) return `✗ 在 .env 里设置 ${e.body.missing}`;
  return `✗ 调用失败：${(e.body.message ?? e.body.code ?? '').slice(0, 160)}`;
};

type Props = { title: string; hint: string; value: Choice; models: ModelInfo[]; efforts: Effort[]; fx: number; onChange: (c: Choice) => void };

export const BrainSlot = ({ title, hint, value, models, efforts, fx, onChange }: Props) => {
  const [ping, setPing] = useState('');
  const test = async () => {
    setPing('测试中…');
    try { setPing(pingText(await pingModel(value.provider), fx)); }
    catch (e) { setPing(pingError(e)); }
  };
  return (
    <fieldset className="slot">
      <legend>{title}</legend>
      <p className="note">{hint}</p>
      <div className="row">
        <label>模型
          <select value={value.provider} onChange={(e) => onChange({ ...value, provider: e.target.value as Provider })}>
            {models.map((m) => (
              <option key={m.id} value={m.id} disabled={!m.available}>{m.label}{m.available ? '' : `（在 .env 里设置 ${m.missing}）`}</option>
            ))}
          </select>
        </label>
        <label>思考
          <select value={value.effort} onChange={(e) => onChange({ ...value, effort: e.target.value as Effort })}>
            {efforts.map((ef) => <option key={ef} value={ef}>{EFFORT_ZH[ef]}</option>)}
          </select>
        </label>
        <button className="btn sm" onClick={test}>测试</button>
        <span aria-live="polite">{ping}</span>
      </div>
    </fieldset>
  );
};
