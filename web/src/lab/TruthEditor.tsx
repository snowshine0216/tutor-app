import { useState } from 'react';
import { saveFixture, type LabResponse, type Subject } from '../api';
import type { Photo } from '../photo';
import { setAnswer, truthFromColumn, type TruthItem } from './view';

type Props = { result: LabResponse; photo: Photo; subject: Subject; labels: string[]; onSaved: () => void };

// Parent types what the child actually wrote; pre-filled from one model's reading.
export const TruthEditor = ({ result, photo, subject, labels, onSaved }: Props) => {
  const okIdx = result.columns.map((c, i) => (c.ok ? i : -1)).filter((i) => i >= 0);
  const [from, setFrom] = useState(okIdx[0] ?? -1);
  const [truth, setTruth] = useState<TruthItem[]>(from >= 0 ? truthFromColumn(result.columns[from]) : []);
  const [note, setNote] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'error'>('idle');

  if (!okIdx.length) return null;
  const pick = (i: number) => { setFrom(i); setTruth(truthFromColumn(result.columns[i])); };
  const colSubject = (() => { const c = result.columns[from]; return c?.ok ? c.subject : 'math'; })();
  const save = async () => {
    setState('saving');
    try {
      await saveFixture({ image: photo.base64, mime: photo.mime, subject: subject === 'auto' ? colSubject : subject, truth, note: note || undefined });
      setState('idle');
      onSaved();
    } catch { setState('error'); }
  };

  return (
    <details className="truth">
      <summary>保存为标准答案（填上孩子真正写的答案，以后可以重复测准确率）</summary>
      <div className="row">
        <label>参考：
          <select value={from} onChange={(e) => pick(Number(e.target.value))}>
            {okIdx.map((i) => <option key={i} value={i}>{labels[i]}</option>)}
          </select>
        </label>
        <input placeholder="备注（如：第 3 页）" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <ol className="truth-list">
        {truth.map((t, i) => (
          <li key={i} value={t.n}>
            <span className="q">{t.question}{t.part && <span className="part-tag">{t.part}</span>}</span>
            <input aria-label={`第 ${t.n} 题${t.part ? `（${t.part}）` : ''}孩子写的答案`} value={t.answer} onChange={(e) => setTruth((tr) => setAnswer(tr, i, e.target.value))} />
          </li>
        ))}
      </ol>
      <button className="btn pri" disabled={state === 'saving' || !truth.length} onClick={save}>{state === 'saving' ? '保存中…' : '保存标准答案'}</button>
      {state === 'error' && <span className="bad"> 保存失败</span>}
    </details>
  );
};
