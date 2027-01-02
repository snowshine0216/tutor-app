import type { Task } from './api';
import { hasUnsavableMinutes, isUnsaved, type Entry } from './saving';
import { TaskDetails } from './TaskDetails';
import type { TaskPhotoControls } from './TaskPhotos';
import type { DragHandleState } from './useTaskDrag';
import { repeatLabel, saveMessage, subjects, summary } from './view';
import type { WriteActions } from './writes';

type Actions = WriteActions & { toggle: () => void };
type Props = {
  task: Task; entry?: Entry; actions: Actions; open: boolean;
  photo?: TaskPhotoControls; edit?: { id: string; disabled: boolean; open: () => void };
  locked?: boolean; drag?: DragHandleState;
};

const CardInfo = ({ task }: { task: Task }) => {
  const repeat = repeatLabel(task);
  const filled = summary(task);
  return <div className="today-task-info">
    <h3>{task.title}</h3>
    <div className="today-chips">
      <span className="today-chip">{subjects[task.subject]}</span>
      {repeat && <span className="today-chip"><span aria-hidden="true">🔁 </span>{repeat}</span>}
    </div>
    {task.detail && <p className="today-detail-copy">说明 · {task.detail}</p>}
    {filled && <p className="today-summary">{filled}</p>}
  </div>;
};

const DragHandle = ({ task, drag }: Pick<Props, 'task' | 'drag'>) => {
  if (task.done || !drag) return null;
  return <button type="button" className="today-drag-handle" aria-label={`拖动排序：${task.title}`}
    disabled={drag.disabled} onPointerDown={drag.onPointerDown} onPointerMove={drag.onPointerMove}
    onPointerUp={drag.onPointerUp} onPointerCancel={drag.onPointerCancel} onKeyDown={drag.onKeyDown}>⋮⋮</button>;
};

const CardButtons = ({ task, open, edit, onToggle }: Pick<Props, 'task' | 'open' | 'edit'> & { onToggle: () => void }) => (
  <div className="today-card-actions today-expand">
    <button type="button" className="today-button" aria-expanded={open}
      aria-label={`${open ? '收起' : '记一记'}：${task.title}`} onClick={onToggle}>
      {open ? '收起' : '记一记'}
    </button>
    {edit && <button type="button" className="today-button" id={edit.id} disabled={edit.disabled}
      aria-label={`修改：${task.title}`} onClick={edit.open}>修改</button>}
  </div>
);

const TaskControls = ({ task, entry, actions, open, photo, edit, locked, drag }: Props) => {
  const headClass = !task.done && drag ? 'today-task-head today-task-head-drag' : 'today-task-head';
  return <fieldset className="today-card-controls" disabled={locked}>
    <div className={headClass}>
      <DragHandle task={task} drag={drag} />
      <button type="button" className="today-tick" aria-label={`${task.done ? '取消完成' : '标记完成'}：${task.title}`}
        aria-pressed={task.done} disabled={entry?.status === 'gone-note'} onClick={() => actions.set({ done: !task.done })}>
        {task.done && '✓'}
      </button>
      <CardInfo task={task} />
      <CardButtons task={task} open={open} edit={edit} onToggle={actions.toggle} />
    </div>
    {open && <TaskDetails task={task} entry={entry} actions={actions} photo={photo} />}
  </fieldset>;
};

const MergeNotices = ({ entry }: { entry?: Entry }) => (
  <>
    {entry?.mergedNotice && <p className="today-save-status" role="status">另一台设备也写了这里的备注，两段都放在这里了。</p>}
    {entry?.status === 'too_long' && entry.tooLongOther !== undefined && <div>
      <p className="today-save-status today-save-failed" role="alert">两台设备都写了很多，放不下。请删短一点再保存。</p>
      <div className="diary-other-box" aria-label="另一台设备的备注">{entry.tooLongOther}</div>
    </div>}
  </>
);

const CardErrors = ({ open, entry, photo }: Pick<Props, 'open' | 'entry' | 'photo'>) => {
  if (open) return null;
  const lines = [
    hasUnsavableMinutes(entry) ? '用时还没保存。' : undefined,
    photo?.state?.error ? photo.state.message : undefined,
    photo?.held?.message,
    photo?.checkMessage,
  ].filter(Boolean);
  return <>{lines.map((line, i) => <p key={i} className="today-save-status today-save-failed" role="status">{line}</p>)}</>;
};

export const TaskCard = (props: Props) => {
  const message = saveMessage(props.entry);
  const statusClass = message === '没保存。' ? 'today-save-status today-save-failed' : 'today-save-status';
  const canRetry = isUnsaved(props.entry) && props.entry?.status !== 'too_long';
  const active = !props.task.done;
  const articleClass = [
    'today-task',
    props.task.done ? 'today-task-done' : '',
    props.drag?.dragging ? 'today-task-dragging' : '',
  ].filter(Boolean).join(' ');
  return <article className={articleClass} data-task-card={active ? props.task.id : undefined}
    data-section-id={active ? (props.task.sectionId ?? 'default') : undefined}>
    <TaskControls {...props} />
    <MergeNotices entry={props.entry} />
    <p className={statusClass} role="status">{message}</p>
    {canRetry && <button type="button" className="today-button" disabled={props.locked} onClick={props.actions.retry}>再试一次</button>}
    <CardErrors open={props.open} entry={props.entry} photo={props.photo} />
  </article>;
};
