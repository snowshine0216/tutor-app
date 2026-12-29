// 配图 editor control inside AttemptEditor: preview, 添加图片/换一张, 移除图片, and 撤销 (T127).
import type { ChangeEvent } from 'react';
import { shrinkPhoto } from '../photo';
import { photoDraftView, pickPhotoFile, type PhotoDraft, type PhotoDraftEvent } from './attempt-photo';
import type { PhotoOwner } from './draft-save';
import './photo.css';

type Props = {
  ownerId?: PhotoOwner; existingUrl?: string; draft: PhotoDraft; error: string; disabled: boolean;
  onStartPick?: () => PhotoOwner | undefined;
  onChange: (event: PhotoDraftEvent, owner?: PhotoOwner) => void;
  onError: (message: string, owner?: PhotoOwner) => void;
  onReading: (reading: boolean, owner?: PhotoOwner) => void;
};

export const handlePickedFile = async (
  file: File,
  owner: PhotoOwner | undefined,
  onChange: Props['onChange'],
  onError: Props['onError'],
  onReading: Props['onReading'],
  shrink: typeof shrinkPhoto = shrinkPhoto,
) => {
  onReading(true, owner);
  const res = await pickPhotoFile(file, shrink);
  onReading(false, owner);
  if (res.ok) { onError('', owner); onChange({ type: 'replace', photo: res.photo }, owner); }
  else onError(res.message, owner);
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

export const AttemptPhotoField = ({ ownerId, existingUrl, draft, error, disabled, onStartPick, onChange, onError, onReading }: Props) => {
  const view = photoDraftView(existingUrl, draft);
  const claim = () => (onStartPick ? onStartPick() : ownerId);
  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void handlePickedFile(file, claim(), onChange, onError, onReading);
  };
  const onRemove = () => { const o = claim(); onError('', o); onChange(existingUrl ? { type: 'remove' } : { type: 'undo' }, o); };
  const onUndo = () => { const o = claim(); onError('', o); onChange({ type: 'undo' }, o); };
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
