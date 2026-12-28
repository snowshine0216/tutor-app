import { useState } from 'react';
import { PhotoPick } from '../components/PhotoPick';
import { PhotoZoom } from '../dashboard/PhotoZoom';
import type { Task, TaskPhoto } from './api';
import { isPhotoBusy, MAX_TASK_PHOTOS, type TaskPhotoState } from './photo-state';
import type { Entry } from './saving';
import './today-photos.css';

type TaskPhotoActions = {
  pick: (file: File) => void;
  retry: () => void;
  remove: (name: string) => void;
  check: (photo: TaskPhoto) => void;
};
export type TaskPhotoControls = { state?: TaskPhotoState; actions: TaskPhotoActions; checking?: boolean };

type ItemProps = {
  photo: TaskPhoto;
  index: number;
  busy: boolean;
  disabled: boolean;
  checking?: boolean;
  confirming: boolean;
  onAsk: () => void;
  onCancel: () => void;
  onRemove: () => void;
  onCheck: () => void;
};

const ConfirmRemove = ({ index, busy, onRemove, onCancel }: Pick<ItemProps, 'index' | 'busy' | 'onRemove' | 'onCancel'>) => (
  <div className="today-photo-confirm" role="group" aria-label={`确认删除做完的练习单 ${index + 1}`}>
    <span>删掉这张照片吗？</span>
    <div className="today-photo-confirm-row">
      <button type="button" className="today-button today-photo-danger" disabled={busy} onClick={onRemove}>删掉</button>
      <button type="button" className="today-button" onClick={onCancel}>不删了</button>
    </div>
  </div>
);

const PhotoItem = (props: ItemProps) => {
  const { photo, index, busy, disabled, checking, confirming } = props;
  const alt = `做完的练习单 ${index + 1}`;
  return <div className="today-photo">
    <PhotoZoom url={photo.url} alt={alt} zoomLabel={`放大${alt}`} closeLabel="关闭"
      thumbClass="today-photo-thumb" dialogClass="today-photo-zoom" onError={() => undefined} />
    <div className="today-photo-buttons">
      <button type="button" className="today-button" disabled={busy || checking} onClick={props.onCheck}>检查这张</button>
      {confirming
        ? <ConfirmRemove index={index} busy={busy || disabled} onRemove={props.onRemove} onCancel={props.onCancel} />
        : <button type="button" className="today-button" disabled={busy || disabled} onClick={props.onAsk}>删除</button>}
    </div>
  </div>;
};

const PhotoFooter = ({ count, state, busy, disabled, actions }: {
  count: number; state?: TaskPhotoState; busy: boolean; disabled: boolean; actions: TaskPhotoActions;
}) => <>
  {count >= MAX_TASK_PHOTOS
    ? <p className="today-photo-limit">最多放 6 张。</p>
    : <div className="today-row today-photo-pick">
      <PhotoPick onFile={(file) => { if (file) actions.pick(file); }} camera="拍照" library="从相册选"
        disabled={busy || disabled} primary={false} />
    </div>}
  <p className={state?.error ? 'today-photo-status today-save-failed' : 'today-photo-status'} role="status">
    {state?.message ?? ''}
  </p>
  {state?.retry && !busy && <button type="button" className="today-button" disabled={disabled}
    onClick={actions.retry}>再试一次</button>}
</>;

export const TaskPhotos = ({ task, entry, controls }: { task: Task; entry?: Entry; controls: TaskPhotoControls }) => {
  const [confirming, setConfirming] = useState<string>();
  const photos = task.photos ?? [];
  const busy = isPhotoBusy(controls.state);
  const disabled = entry?.status === 'gone-note';
  return <div className="today-photos">
    <div className="today-field-label">做完的练习单</div>
    <div className="today-photos-list">
      {photos.map((photo, index) => <PhotoItem key={photo.name} photo={photo} index={index} busy={busy}
        disabled={disabled} checking={controls.checking} confirming={confirming === photo.name}
        onAsk={() => setConfirming(photo.name)} onCancel={() => setConfirming(undefined)}
        onRemove={() => { setConfirming(undefined); controls.actions.remove(photo.name); }}
        onCheck={() => controls.actions.check(photo)} />)}
    </div>
    <PhotoFooter count={photos.length} state={controls.state} busy={busy} disabled={disabled} actions={controls.actions} />
  </div>;
};
