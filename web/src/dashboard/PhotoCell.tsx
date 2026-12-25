// Worksheet page photo thumbnail, zoom dialog and retry UI for a row in 答题记录 (T127).
import { useState } from 'react';
import type { AttemptRow } from '../api';
import { PhotoZoom } from './PhotoZoom';
import { initialPhotoState, nextPhotoState, photoCell, type PhotoCellModel } from './photo-cell';
import './photo.css';

type ViewProps = { model: PhotoCellModel; onError: () => void; onLoad: () => void; onRetry: () => void };

const ImageCell = ({ model, onError, onLoad }: { model: Extract<PhotoCellModel, { kind: 'image' }>; onError: () => void; onLoad: () => void }) => (
  <div className="mist-photo" data-photo="image">
    <PhotoZoom url={model.src} alt={model.alt} zoomLabel={model.zoomLabel} closeLabel={model.closeLabel}
      thumbClass="photo-thumb" dialogClass="photo-zoom" allowFullSize onError={onError} onLoad={onLoad} />
  </div>
);

const FailedCell = ({ model, onError, onLoad, onRetry }: { model: Extract<PhotoCellModel, { kind: 'failed' }>; onError: () => void; onLoad: () => void; onRetry: () => void }) => (
  <div className="mist-photo failed" data-photo="failed">
    <span className="photo-error" role="status">{model.message}</span>
    <button type="button" className="btn sm" aria-label={model.retryLabel} aria-busy={model.retrying} disabled={model.retrying} onClick={onRetry}>重试</button>
    {model.retrying && <img key={model.src} className="photo-retry-probe" src={model.src} alt="" onLoad={onLoad} onError={onError} />}
  </div>
);

export const PhotoCellView = ({ model, onError, onLoad, onRetry }: ViewProps) => {
  if (model.kind === 'none') return null;
  if (model.kind === 'image') return <ImageCell model={model} onError={onError} onLoad={onLoad} />;
  return <FailedCell model={model} onError={onError} onLoad={onLoad} onRetry={onRetry} />;
};

const StatefulPhoto = ({ row }: { row: Pick<AttemptRow, 'question' | 'photo'> }) => {
  const [state, setState] = useState(initialPhotoState);
  const dispatch = (event: 'error' | 'retry' | 'load') => setState((prev) => nextPhotoState(prev, event));
  return <PhotoCellView model={photoCell(row, state)} onError={() => dispatch('error')} onLoad={() => dispatch('load')} onRetry={() => dispatch('retry')} />;
};

export const PhotoCell = ({ row }: { row: Pick<AttemptRow, 'question' | 'photo'> }) =>
  row.photo?.url ? <StatefulPhoto key={row.photo.url} row={row} /> : null;
