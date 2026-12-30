// Optional reference photo picker for 生成练习单 when opened from chosen questions (T158).
import type { ChangeEvent } from 'react';
import {
  MAX_WORKSHEET_PHOTOS, PHOTO_LIMIT_TEXT, photoModelNotice,
  type SavedPhotoGroup, type UploadedWorksheetPhoto,
} from './worksheet-photos';

type Props = {
  groups: readonly SavedPhotoGroup[];
  tickedUrls: readonly string[];
  uploads: readonly UploadedWorksheetPhoto[];
  modelName: string;
  error: string;
  busy?: boolean;
  onToggle: (url: string) => void;
  onFiles: (files: File[]) => void;
  onRemove: (id: string) => void;
};

const SavedPhotoOption = ({ group, checked, disabled, onToggle }: {
  group: SavedPhotoGroup; checked: boolean; disabled: boolean; onToggle: (url: string) => void;
}) => {
  const caption = group.labels.join('；');
  return (
    <label className={`wp-item${disabled ? ' disabled' : ''}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={`使用参考图片：${caption}`}
        onChange={() => onToggle(group.url)}
      />
      <img src={group.url} alt={`题目参考图片：${caption}`} />
      <span className="wp-label">{caption}</span>
    </label>
  );
};

const UploadedItem = ({ item, index, onRemove }: {
  item: UploadedWorksheetPhoto; index: number; onRemove: (id: string) => void;
}) => (
  <div className="wp-upload">
    <img src={item.dataUrl} alt={`已上传参考图片 ${index + 1}`} />
    <button type="button" className="btn sm" aria-label={`移除上传图片 ${index + 1}`} onClick={() => onRemove(item.id)}>移除</button>
  </div>
);

const pickFiles = (onFiles: Props['onFiles']) => (e: ChangeEvent<HTMLInputElement>) => {
  const files = Array.from(e.target.files ?? []);
  e.target.value = '';
  if (files.length) onFiles(files);
};

const PhotoActionsRow = ({ atLimit, busy, onFiles }: { atLimit: boolean; busy: boolean; onFiles: (files: File[]) => void }) => {
  const handleFiles = pickFiles(onFiles);
  const disabled = atLimit || busy;
  return (
    <div className="row wp-actions">
      <label className={`btn sm${disabled ? ' disabled' : ''}`}>📷 拍照
        <input className="sr" type="file" accept="image/*" capture="environment" aria-label="拍照添加参考图片" disabled={disabled} onChange={handleFiles} />
      </label>
      <label className={`btn sm${disabled ? ' disabled' : ''}`}>🖼️ 从相册选
        <input className="sr" type="file" accept="image/*" multiple aria-label="从相册选参考图片" disabled={disabled} onChange={handleFiles} />
      </label>
    </div>
  );
};

const PhotoNotices = ({ total, modelName, error, busy }: { total: number; modelName: string; error: string; busy?: boolean }) => (
  <>
    {busy && <p className="note" role="status">正在读取图片…</p>}
    {total >= MAX_WORKSHEET_PHOTOS && <p className="note" role="status">{PHOTO_LIMIT_TEXT}</p>}
    {total > 0 && <p className="note" role="status">{photoModelNotice(modelName || '看图模型')}</p>}
    {error && <p className="photo-error" role="alert">{error}</p>}
  </>
);

export const WorksheetPhotosField = ({
  groups, tickedUrls, uploads, modelName, error, busy = false, onToggle, onFiles, onRemove,
}: Props) => {
  const total = tickedUrls.length + uploads.length;
  const ticked = new Set(tickedUrls);
  return (
    <fieldset className="worksheet-photos">
      <legend>参考图片（可选，最多 6 张）</legend>
      {groups.length > 0 && <div className="wp-grid">{groups.map((g) => (
        <SavedPhotoOption key={g.url} group={g} checked={ticked.has(g.url)} disabled={busy || (!ticked.has(g.url) && total >= MAX_WORKSHEET_PHOTOS)} onToggle={onToggle} />
      ))}</div>}
      <PhotoActionsRow atLimit={total >= MAX_WORKSHEET_PHOTOS} busy={busy} onFiles={onFiles} />
      {uploads.length > 0 && <div className="wp-uploads">{uploads.map((u, i) => <UploadedItem key={u.id} item={u} index={i} onRemove={onRemove} />)}</div>}
      <PhotoNotices total={total} modelName={modelName} error={error} busy={busy} />
    </fieldset>
  );
};
