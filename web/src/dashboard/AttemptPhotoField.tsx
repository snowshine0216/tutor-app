// 配图 editor control inside AttemptEditor: preview, 添加图片/换一张, 移除图片, and 撤销 (T127).
import type { ChangeEvent } from 'react';
import { shrinkPhoto } from '../photo';
import { PHOTO_READ_ERROR, photoDraftView, pickPhotoFile, type PhotoDraft, type PhotoDraftEvent } from './attempt-photo';
import type { PhotoOwner } from './draft-save';
import './photo.css';

type Props = {
  ownerId?: PhotoOwner; existingUrl?: string; draft: PhotoDraft; error: string; disabled: boolean; reading?: boolean;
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
  let res: Awaited<ReturnType<typeof pickPhotoFile>>;
  try { res = await pickPhotoFile(file, shrink); }
  catch { res = { ok: false, message: PHOTO_READ_ERROR }; }
  finally { onReading(false, owner); }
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

export const AttemptPhotoField = ({ ownerId, existingUrl, draft, error, disabled, reading = false, onStartPick, onChange, onError, onReading }: Props) => {
  const view = photoDraftView(existingUrl, draft), claim = () => (onStartPick ? onStartPick() : ownerId);
  const send = (ev: PhotoDraftEvent) => { const o = claim(); onError('', o); onChange(ev, o); };
  const onFile = (e: ChangeEvent<HTMLInputElement>) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void handlePickedFile(file, claim(), onChange, onError, onReading); };
  return (
    <div className="attempt-photo-field" role="group" aria-label="配图">
      <span>配图</span>
      {view.previewUrl && <img className="attempt-photo-preview" src={view.previewUrl} alt="配图预览" />}
      {view.pendingNote && <span className="note">{view.pendingNote}</span>}
      {reading && <span className="note" role="status">正在读取图片…</span>}
      <PhotoActions pickLabel={view.pickLabel} canRemove={view.canRemove} canUndo={view.canUndo} disabled={disabled}
        onFile={onFile} onRemove={() => send(existingUrl ? { type: 'remove' } : { type: 'undo' })} onUndo={() => send({ type: 'undo' })} />
      {error && <span className="photo-error" role="alert">{error}</span>}
    </div>
  );
};
