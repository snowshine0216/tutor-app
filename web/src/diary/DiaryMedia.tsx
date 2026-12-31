// Diary photos & videos panel: counters, add buttons, lazy thumbnail grid, multi-select bulk remove.
import { useRef, useState } from 'react';
import type { DiaryMediaItem, DiaryMediaKind, DiaryMediaLimits } from '@tutor/shared';
import { useDiaryMediaOn } from '../tutor';
import { ConfirmBanner, DisabledHints, MediaControls, MediaTile, SelectBar, UploadQueue } from './DiaryMediaParts';
import { DiaryMediaViewer } from './DiaryMediaViewer';
import { useDiaryMedia, type UploadTask } from './useDiaryMedia';

type ViewProps = {
  limits: DiaryMediaLimits;
  items: DiaryMediaItem[];
  uploads: UploadTask[];
  error: string | null;
  busy: boolean;
  selecting: boolean;
  selected: Set<string>;
  confirmIds: string[] | null;
  onAddFiles: (kind: DiaryMediaKind, files: File[]) => void;
  onCancelUpload: (id: string) => void;
  onOpen: (item: DiaryMediaItem) => void;
  onToggleSelectMode: () => void;
  onToggleItem: (id: string) => void;
  onSelectAll: () => void;
  onRequestDelete: (ids: string[]) => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
};

const MediaGrid = ({ p }: { p: ViewProps }) => (
  <div className="diary-media-grid">
    {p.items.map((item) => (
      <MediaTile key={item.id} item={item} selecting={p.selecting} checked={p.selected.has(item.id)}
        onOpen={() => p.onOpen(item)} onToggle={() => p.onToggleItem(item.id)} />
    ))}
  </div>
);

const onFileChange = (kind: DiaryMediaKind, el: HTMLInputElement, onAdd: ViewProps['onAddFiles']) => {
  const files = el.files ? Array.from(el.files) : [];
  el.value = '';
  if (files.length > 0) onAdd(kind, files);
};

const MediaInputs = ({ photoRef, videoRef, onAdd }: {
  photoRef: React.RefObject<HTMLInputElement | null>; videoRef: React.RefObject<HTMLInputElement | null>; onAdd: ViewProps['onAddFiles'];
}) => (
  <>
    <input ref={photoRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => onFileChange('photo', e.currentTarget, onAdd)} />
    <input ref={videoRef} type="file" accept="video/mp4,video/quicktime,video/webm" multiple hidden onChange={(e) => onFileChange('video', e.currentTarget, onAdd)} />
  </>
);

export const DiaryMediaView = (p: ViewProps) => {
  const photoRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const photos = p.items.filter((i) => i.kind === 'photo').length;
  const pick = (k: DiaryMediaKind) => (k === 'photo' ? photoRef.current?.click() : videoRef.current?.click());
  return (
    <div className="diary-media">
      <MediaInputs photoRef={photoRef} videoRef={videoRef} onAdd={p.onAddFiles} />
      <MediaControls limits={p.limits} photoCount={photos} videoCount={p.items.length - photos} hasItems={p.items.length > 0} selecting={p.selecting} busy={p.busy} onPick={pick} onToggleSelectMode={p.onToggleSelectMode} />
      <DisabledHints limits={p.limits} />
      {p.error && <p className="diary-error-banner" role="alert">{p.error}</p>}
      <UploadQueue uploads={p.uploads} onCancel={p.onCancelUpload} />
      {p.selecting && <SelectBar total={p.items.length} selectedCount={p.selected.size} busy={p.busy} onSelectAll={p.onSelectAll} onDelete={() => p.onRequestDelete([...p.selected])} />}
      {p.confirmIds && <ConfirmBanner ids={p.confirmIds} busy={p.busy} onConfirm={p.onConfirmDelete} onCancel={p.onCancelDelete} />}
      {p.items.length > 0 && <MediaGrid p={p} />}
    </div>
  );
};

const nextSelected = (prev: Set<string>, id: string): Set<string> => {
  const next = new Set(prev);
  if (next.has(id)) next.delete(id); else next.add(id);
  return next;
};

const useMediaSelection = (items: DiaryMediaItem[]) => {
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [confirmIds, setConfirmIds] = useState<string[] | null>(null);
  const reset = () => { setConfirmIds(null); setSelected(new Set()); setSelecting(false); };
  const toggleMode = () => { setSelecting((s) => !s); setSelected(new Set()); setConfirmIds(null); };
  const toggleItem = (id: string) => { setSelected((prev) => nextSelected(prev, id)); setConfirmIds(null); };
  const toggleAll = () => {
    setSelected((prev) => (prev.size === items.length ? new Set() : new Set(items.map((i) => i.id))));
    setConfirmIds(null);
  };
  return { selecting, selected, confirmIds, setConfirmIds, reset, toggleMode, toggleItem, toggleAll };
};

const DiaryMediaInner = ({
  media, sel, viewerId, setViewerId,
}: {
  media: ReturnType<typeof useDiaryMedia>; sel: ReturnType<typeof useMediaSelection>;
  viewerId: string | null; setViewerId: (id: string | null) => void;
}) => {
  const doDelete = async (ids: string[]) => { await media.removeIds(ids); sel.reset(); setViewerId(null); };
  const onConfirm = () => { if (sel.confirmIds) void doDelete(sel.confirmIds); };
  const openItem = (item: DiaryMediaItem) => { setViewerId(item.id); void media.refresh(); };
  const viewer = viewerId ? media.items.find((i) => i.id === viewerId) ?? null : null;
  return (
    <>
      <DiaryMediaView
        limits={media.limits!} items={media.items} uploads={media.uploads} error={media.error} busy={media.busy}
        selecting={sel.selecting} selected={sel.selected} confirmIds={sel.confirmIds}
        onAddFiles={(k, f) => { void media.addFiles(k, f); }} onCancelUpload={media.cancelUpload} onOpen={openItem}
        onToggleSelectMode={sel.toggleMode} onToggleItem={sel.toggleItem} onSelectAll={sel.toggleAll}
        onRequestDelete={sel.setConfirmIds} onConfirmDelete={onConfirm} onCancelDelete={() => sel.setConfirmIds(null)}
      />
      {viewer && <DiaryMediaViewer key={viewer.id} item={viewer} onClose={() => setViewerId(null)} onDelete={(id) => { void doDelete([id]); }} onRefresh={() => { void media.refresh(); }} />}
    </>
  );
};

export const DiaryMedia = ({ day }: { day: string }) => {
  const enabled = useDiaryMediaOn();
  const media = useDiaryMedia(day, enabled);
  const sel = useMediaSelection(media.items);
  const [viewerId, setViewerId] = useState<string | null>(null);
  if (!enabled || (!media.limits && !media.error)) return null;
  if (media.error && !media.limits) {
    return (
      <div className="diary-media">
        <p className="diary-error-banner" role="alert">
          <span>{media.error}</span>
          <button type="button" className="today-button" onClick={media.retry}>再试一次</button>
        </p>
      </div>
    );
  }
  return <DiaryMediaInner media={media} sel={sel} viewerId={viewerId} setViewerId={setViewerId} />;
};
