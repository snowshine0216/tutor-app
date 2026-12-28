import { useState } from 'react';
import { CHECK_CONFIRM_MSG } from '../check/photo-state';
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
export type TaskPhotoControls = {
  state?: TaskPhotoState;
  checkMessage?: string;
  confirmCheck?: { photo: TaskPhoto; onConfirm: () => void; onCancel: () => void };
  actions: TaskPhotoActions;
  checking?: boolean;
};

type ItemProps = {
  photo: TaskPhoto;
  index: number;
  busy: boolean;
  disabled: boolean;
  checking?: boolean;
  confirming: boolean;
  confirmCheck?: { onConfirm: () => void; onCancel: () => void };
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

const ConfirmReplaceCheck = ({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) => (
  <div className="today-photo-confirm" role="group" aria-label="确认替换检查作业中的照片">
    <span>{CHECK_CONFIRM_MSG}</span>
    <div className="today-photo-confirm-row">
      <button type="button" className="today-button today-primary" onClick={onConfirm}>换成这张</button>
      <button type="button" className="today-button" onClick={onCancel}>不换</button>
    </div>
  </div>
);

const PhotoItem = (props: ItemProps) => {
  const { photo, index, busy, disabled, checking, confirming, confirmCheck } = props;
  const alt = `做完的练习单 ${index + 1}`;
  return <div className="today-photo">
    <PhotoZoom url={photo.url} alt={alt} zoomLabel={`放大${alt}`} closeLabel="关闭"
      thumbClass="today-photo-thumb" dialogClass="today-photo-zoom" onError={() => undefined} />
    <div className="today-photo-buttons">
      <button type="button" className="today-button" disabled={busy || checking} onClick={props.onCheck}>检查这张</button>
      {confirmCheck && <ConfirmReplaceCheck {...confirmCheck} />}
      {confirming
        ? <ConfirmRemove index={index} busy={busy || disabled} onRemove={props.onRemove} onCancel={props.onCancel} />
        : <button type="button" className="today-button" disabled={busy || disabled} onClick={props.onAsk}>删除</button>}
    </div>
  </div>;
};

const PhotoFooter = ({ count, state, checkMessage, busy, disabled, actions }: {
  count: number; state?: TaskPhotoState; checkMessage?: string; busy: boolean; disabled: boolean; actions: TaskPhotoActions;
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
  {checkMessage && <p className="today-photo-status today-save-failed" role="status">{checkMessage}</p>}
</>;

export const TaskPhotosList = ({ photos, busy, disabled, checking, confirming, confirmCheck, onAsk, onCancel, onRemove, onCheck }: {
  photos: readonly TaskPhoto[]; busy: boolean; disabled: boolean; checking?: boolean; confirming?: string;
  confirmCheck?: TaskPhotoControls['confirmCheck']; onAsk: (name: string) => void; onCancel: () => void;
  onRemove: (name: string) => void; onCheck: (photo: TaskPhoto) => void;
}) => (
  <div className="today-photos-list">
    {photos.map((photo, index) => <PhotoItem key={photo.name} photo={photo} index={index} busy={busy}
      disabled={disabled} checking={checking} confirming={confirming === photo.name}
      confirmCheck={confirmCheck?.photo.name === photo.name ? confirmCheck : undefined}
      onAsk={() => onAsk(photo.name)} onCancel={onCancel}
      onRemove={() => onRemove(photo.name)}
      onCheck={() => onCheck(photo)} />)}
  </div>
);

export const TaskPhotos = ({ task, entry, controls }: { task: Task; entry?: Entry; controls: TaskPhotoControls }) => {
  const [confirming, setConfirming] = useState<string>();
  const photos = task.photos ?? [];
  const busy = isPhotoBusy(controls.state);
  const disabled = entry?.status === 'gone-note' || entry?.status === 'gone' || Boolean(controls.state?.missing);
  return <div className="today-photos">
    <div className="today-field-label">做完的练习单</div>
    <TaskPhotosList photos={photos} busy={busy} disabled={disabled} checking={controls.checking}
      confirming={confirming} confirmCheck={controls.confirmCheck}
      onAsk={setConfirming} onCancel={() => setConfirming(undefined)}
      onRemove={(name) => { setConfirming(undefined); controls.actions.remove(name); }}
      onCheck={controls.actions.check} />
    <PhotoFooter count={photos.length} state={controls.state} checkMessage={controls.checkMessage}
      busy={busy} disabled={disabled} actions={controls.actions} />
  </div>;
};
