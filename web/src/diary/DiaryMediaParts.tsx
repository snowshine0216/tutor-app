// Presentational subcomponents for the diary photos & videos panel.
import {
  diaryMediaDisabledMessage, formatMediaDuration,
  type DiaryMediaItem, type DiaryMediaKind, type DiaryMediaLimits,
} from '@tutor/shared';
import type { UploadTask } from './useDiaryMedia';

export const MediaControls = ({
  limits, photoCount, videoCount, hasItems, selecting, busy, onPick, onToggleSelectMode,
}: {
  limits: DiaryMediaLimits; photoCount: number; videoCount: number; hasItems: boolean;
  selecting: boolean; busy: boolean; onPick: (k: DiaryMediaKind) => void; onToggleSelectMode: () => void;
}) => (
  <div className="diary-media-head">
    <span className="diary-media-count">照片 {photoCount}/{limits.photos} · 视频 {videoCount}/{limits.videos}</span>
    <div className="diary-media-btns">
      <button type="button" className="today-button" disabled={busy || limits.photos <= 0} onClick={() => onPick('photo')}>添加照片</button>
      <button type="button" className="today-button" disabled={busy || limits.videos <= 0} onClick={() => onPick('video')}>添加视频</button>
      {hasItems && (
        <button type="button" className="today-button" disabled={busy} onClick={onToggleSelectMode}>
          {selecting ? '取消' : '选择'}
        </button>
      )}
    </div>
  </div>
);

export const DisabledHints = ({ limits }: { limits: DiaryMediaLimits }) => {
  if (limits.photos > 0 && limits.videos > 0) return null;
  return (
    <p className="diary-media-hint">
      {limits.photos <= 0 && <span>{diaryMediaDisabledMessage('photo')}</span>}
      {limits.videos <= 0 && <span>{diaryMediaDisabledMessage('video')}</span>}
    </p>
  );
};

export const UploadQueue = ({ uploads, onCancel }: { uploads: UploadTask[]; onCancel: (id: string) => void }) => {
  if (uploads.length === 0) return null;
  return (
    <ul className="diary-upload-list" aria-label="正在上传">
      {uploads.map((u) => (
        <li key={u.id} className="diary-upload-row">
          <span className="diary-upload-name">{u.name}</span>
          <progress max={100} value={u.progress} />
          <span>{u.progress}%</span>
          <button type="button" className="today-button" onClick={() => onCancel(u.id)}>取消</button>
        </li>
      ))}
    </ul>
  );
};

export const SelectBar = ({
  total, selectedCount, busy, onSelectAll, onDelete,
}: { total: number; selectedCount: number; busy: boolean; onSelectAll: () => void; onDelete: () => void }) => (
  <div className="diary-select-bar" role="toolbar" aria-label="批量操作">
    <span>已选 {selectedCount} 项</span>
    <button type="button" className="today-button" onClick={onSelectAll}>{selectedCount === total ? '取消全选' : '全选'}</button>
    <button type="button" className="today-button diary-danger-btn" disabled={busy || selectedCount === 0} onClick={onDelete}>
      删除所选 ({selectedCount})
    </button>
  </div>
);

export const MediaTile = ({
  item, selecting, checked, onOpen, onToggle,
}: { item: DiaryMediaItem; selecting: boolean; checked: boolean; onOpen: () => void; onToggle: () => void }) => (
  <button
    type="button" className={`diary-media-tile${checked ? ' is-selected' : ''}`}
    aria-label={item.kind === 'photo' ? '日记照片' : `日记视频 ${formatMediaDuration(item.durationSec ?? 0)}`}
    aria-pressed={selecting ? checked : undefined}
    onClick={selecting ? onToggle : onOpen}
  >
    {item.thumbUrl ? (
      <img src={item.thumbUrl} alt="" loading="lazy" decoding="async" />
    ) : (
      <span className="diary-media-fallback">{item.kind === 'video' ? '视频' : '照片'}</span>
    )}
    {item.kind === 'video' && (
      <span className="diary-video-badge" aria-hidden="true">▶ {formatMediaDuration(item.durationSec ?? 0)}</span>
    )}
    {selecting && <span className={`diary-check-dot${checked ? ' is-on' : ''}`} aria-hidden="true">{checked ? '✓' : ''}</span>}
  </button>
);

export const ConfirmBanner = ({
  ids, busy, onConfirm, onCancel,
}: { ids: string[]; busy: boolean; onConfirm: () => void; onCancel: () => void }) => (
  <div className="diary-error-banner" role="alert">
    <span>确认删掉这 {ids.length} 项吗？</span>
    <span className="diary-inline-confirm">
      <button type="button" className="today-button diary-danger-btn" disabled={busy} onClick={onConfirm}>删掉</button>
      <button type="button" className="today-button" onClick={onCancel}>不删了</button>
    </span>
  </div>
);
