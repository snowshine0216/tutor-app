// 配图 editor control inside AttemptEditor: preview, 添加图片/换一张, 移除图片, and 撤销 (T127).
import type { ChangeEvent } from 'react';
import { shrinkPhoto } from '../photo';
import { photoDraftView, pickPhotoFile, type PhotoDraft, type PhotoDraftEvent } from './attempt-photo';
import './photo.css';

type Props = {
  existingUrl?: string; draft: PhotoDraft; error: string; disabled: boolean;
  onChange: (event: PhotoDraftEvent) => void; onError: (message: string) => void; onReading: (reading: boolean) => void;
};

const handlePickedFile = async (file: File, onChange: Props['onChange'], onError: Props['onError'], onReading: Props['onReading']) => {
  onReading(true);
  const res = await pickPhotoFile(file, shrinkPhoto);
  onReading(false);
  if (res.ok) { onError(''); onChange({ type: 'replace', photo: res.photo }); }
  else onError(res.message);
};

const PhotoActions = ({ pickLabel, canRemove, canUndo, disabled, onFile, onRemove, onUndo }: {
  pickLabel: '添加图片' | '换一张'; canRemove: boolean; canUndo: boolean; disabled: boolean;
  onFile: (e: ChangeEvent<HTMLInputElement>) => void; onRemove: () => void; onUndo: () => void;
}) => (
  <div className="row">
    <label className="btn sm">{pickLabel}
      <input className="sr" type="file" accept="image/*" aria-label={pickLabel} disabled={disabled} onChange={onFile} />
    </label>
    {canRemove && <button type="button" className="btn sm" disabled={disabled} onClick={onRemove}>移除图片</button>}
    {canUndo && <button type="button" className="btn sm" disabled={disabled} onClick={onUndo}>撤销</button>}
  </div>
);

export const AttemptPhotoField = ({ existingUrl, draft, error, disabled, onChange, onError, onReading }: Props) => {
  const view = photoDraftView(existingUrl, draft);
  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void handlePickedFile(file, onChange, onError, onReading);
  };
  const onRemove = () => { onError(''); onChange(existingUrl ? { type: 'remove' } : { type: 'undo' }); };
  const onUndo = () => { onError(''); onChange({ type: 'undo' }); };
  return (
    <div className="attempt-photo-field" role="group" aria-label="配图">
      <span>配图</span>
      {view.previewUrl && <img className="attempt-photo-preview" src={view.previewUrl} alt="配图预览" />}
      {view.pendingNote && <span className="note">{view.pendingNote}</span>}
      <PhotoActions pickLabel={view.pickLabel} canRemove={view.canRemove} canUndo={view.canUndo} disabled={disabled} onFile={onFile} onRemove={onRemove} onUndo={onUndo} />
      {error && <span className="photo-error" role="alert">{error}</span>}
    </div>
  );
};
