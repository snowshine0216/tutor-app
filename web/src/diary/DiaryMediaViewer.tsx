// Lightbox viewer for a diary photo or video (video uses metadata preload + native Range 206 streaming).
import { useEffect, useState } from 'react';
import type { DiaryMediaItem } from '@tutor/shared';

type Props = { item: DiaryMediaItem; onClose: () => void; onDelete: (id: string) => void; onRefresh?: () => void };

const ViewerBar = ({
  confirming, onClose, onAsk, onCancel, onConfirm,
}: { confirming: boolean; onClose: () => void; onAsk: () => void; onCancel: () => void; onConfirm: () => void }) => (
  <div className="diary-viewer-bar">
    <button type="button" className="today-button" onClick={onClose}>关闭</button>
    {!confirming ? (
      <button type="button" className="today-button diary-danger-btn" onClick={onAsk}>删除</button>
    ) : (
      <span className="diary-inline-confirm">
        <span>确认删掉这 1 项吗？</span>
        <button type="button" className="today-button diary-danger-btn" onClick={onConfirm}>删掉</button>
        <button type="button" className="today-button" onClick={onCancel}>不删了</button>
      </span>
    )}
  </div>
);

const ViewerBody = ({ item, onError }: { item: DiaryMediaItem; onError: () => void }) =>
  item.kind === 'photo'
    ? <img className="diary-viewer-media" src={item.url} alt="日记照片" onError={onError} />
    : <video className="diary-viewer-media" controls playsInline preload="metadata" poster={item.thumbUrl ?? undefined} src={item.url} onError={onError} />;

export const DiaryMediaViewer = ({ item, onClose, onDelete, onRefresh }: Props) => {
  const [confirming, setConfirming] = useState(false);
  const [retriedId, setRetriedId] = useState<string | null>(null);
  const onError = () => { if (retriedId !== item.id) { setRetriedId(item.id); onRefresh?.(); } };
  useEffect(() => { setConfirming(false); }, [item.id]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="diary-viewer-backdrop" role="dialog" aria-modal="true" aria-label={item.kind === 'photo' ? '查看照片' : '播放视频'} onClick={onClose}>
      <div className="diary-viewer-card" onClick={(e) => e.stopPropagation()}>
        <ViewerBar confirming={confirming} onClose={onClose} onAsk={() => setConfirming(true)} onCancel={() => setConfirming(false)} onConfirm={() => onDelete(item.id)} />
        <ViewerBody item={item} onError={onError} />
      </div>
    </div>
  );
};
