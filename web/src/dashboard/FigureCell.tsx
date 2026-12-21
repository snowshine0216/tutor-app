// figure.display: thumbnail + accessible zoom (native modal dialog: focus trap, Escape, backdrop click) for a row's own
// figure, or the 配图缺失 state with manual reattachment (upload -> stage -> PUT /api/attempts/:id/figure).
import { useRef, useState } from 'react';
import { replaceAttemptFigure, type AttemptRow } from '../api';
import { stageUpload } from '../figure/stage';
import { figureCell } from './figure-cell';

const Zoom = ({ url, alt, zoomLabel, closeLabel }: { url: string; alt: string; zoomLabel: string; closeLabel: string }) => {
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" className="figure-thumb" aria-label={zoomLabel} onClick={() => dialog.current?.showModal()}>
      <img src={url} alt={alt} loading="lazy" />
    </button>
    <dialog ref={dialog} className="figure-zoom" aria-label={alt} onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}>
      <img src={url} alt={alt} />
      <button type="button" className="btn sm" autoFocus onClick={() => dialog.current?.close()}>{closeLabel}</button>
    </dialog>
  </>;
};

type Occurrence = { scope: string; n: number; part: string };
const Attach = ({ id, label, occurrence, refresh }: { id: string; label: string; occurrence: Occurrence; refresh: () => void }) => {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const attach = async (file: File) => {
    setState('busy');
    try {
      const { ref } = await stageUpload(file, occurrence);
      await replaceAttemptFigure(id, { ref, n: occurrence.n, part: occurrence.part });
      setState('idle'); refresh();
    } catch { setState('failed'); }
  };
  return <>
    <label className="btn sm" aria-busy={state === 'busy'}>{state === 'busy' ? '正在保存…' : '补充原图'}
      <input className="sr" type="file" accept="image/*" aria-label={label} disabled={state === 'busy'}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void attach(f); }} />
    </label>
    {state === 'failed' && <span className="note" role="alert">没能保存原图，请重试。</span>}
  </>;
};

export const FigureCell = ({ row, refresh }: { row: AttemptRow; refresh: () => void }) => {
  const cell = figureCell(row);
  if (cell.kind === 'none') return null;
  if (cell.kind === 'image') return <div className="mist-figure" data-figure="image"><Zoom {...cell} /></div>;
  return <div className="mist-figure missing" data-figure="missing">
    <span className="figure-gap">{cell.label}</span>
    {cell.occurrence && <Attach id={row.id} label={cell.attachLabel} occurrence={cell.occurrence} refresh={refresh} />}
  </div>;
};
