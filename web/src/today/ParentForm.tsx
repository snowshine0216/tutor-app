import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { Task, TaskSection } from './api';
import { buildDelete, buildRequest, formFor, type FormDraft, type FormErrors } from './form';
import { MainFields, ScheduleFields, ScopeFields } from './ParentFields';
import { sentFormKeys } from './parent-idempotency';
import { isFormDirty } from './unsaved';
import type { ParentTasks } from './useParentTasks';

type Props = { day: string; task?: Task; parent: ParentTasks; sections?: readonly TaskSection[] };

const DeletePrompt = ({ task, confirm, cancel }: {
  task: Task; confirm: (scope: FormDraft['scope']) => void; cancel: () => void;
}) => {
  const id = useId();
  const repeats = task.repeat !== 'none';
  const hasPhotos = Boolean(task.photos?.length);
  return <fieldset className="today-field today-delete">
    <legend>要删除这个任务吗？</legend>
    <button type="button" className="today-button" onClick={() => confirm('day')} aria-describedby={hasPhotos ? id : undefined}>
      {repeats ? '只删这一天' : '确定删除'}
    </button>
    {hasPhotos && <p id={id}>这天的照片也会删掉。</p>}
    {repeats && <div>
      <button type="button" className="today-button" onClick={() => confirm('onward')} aria-describedby={id + '-later'}>这天和以后都删</button>
      <p id={id + '-later'}>这天和以后的照片也会删掉。</p>
    </div>}
    <button type="button" className="today-button" onClick={cancel}>不删了</button>
  </fieldset>;
};

const Actions = ({ task, deleting, prompt, parent, day, draft }: Props & {
  deleting: boolean; prompt: (show: boolean) => void; draft: FormDraft;
}) => (
  deleting && task && !parent.feedback?.missing
    ? <DeletePrompt task={task} confirm={(scope) => void parent.submit(buildDelete(task, day, scope), true, draft)}
        cancel={() => prompt(false)} />
    : <div className="today-row">
      <button type="submit" className="today-button today-primary" disabled={parent.feedback?.missing}>保存</button>
      <button type="button" className="today-button" onClick={() => parent.close()}>取消</button>
      {task && <button type="button" className="today-button" onClick={() => prompt(true)} disabled={parent.feedback?.missing}>删除</button>}
    </div>
);

const useSyncDraft = (parent: ParentTasks, dirty: boolean, draft: FormDraft) => {
  useEffect(() => {
    parent.setDirty(dirty);
    return () => parent.setDirty(false);
  }, [dirty, parent.setDirty]);
  useEffect(() => { parent.reportDraft(draft); }, [draft, parent.reportDraft]);
};

const useDraft = (day: string, task: Task | undefined, parent: ParentTasks) => {
  const defaultSection = parent.editor?.sectionId ?? null;
  const [draft, setDraft] = useState(() => parent.editor?.draft ?? formFor(day, task, defaultSection));
  const [errors, setErrors] = useState<FormErrors>({});
  useSyncDraft(parent, isFormDirty(draft, day, task, defaultSection), draft);
  const update = (patch: Partial<FormDraft>) => { setDraft((old) => ({ ...old, ...patch })); setErrors({}); };
  const save = () => {
    if (parent.busy || parent.feedback?.missing) return;
    const force = sentFormKeys(parent.currentSubmitted?.() ?? parent.editor?.lastSubmitted);
    const result = buildRequest(draft, day, task, force);
    if (result.errors) { setErrors(result.errors); return; }
    if (result.request) { void parent.submit(result.request, false, draft); return; }
    parent.close();
  };
  return { draft, errors, update, save };
};

const Feedback = ({ parent }: Pick<Props, 'parent'>) => (
  <p className={parent.feedback?.error ? 'today-parent-status today-parent-error' : 'today-parent-status'}
    role="status">{parent.feedback?.text}</p>
);

const useTitleFocus = () => {
  const focus = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => { focus.current?.focus(); }, []);
  return focus;
};

export const ParentForm = (props: Props) => {
  const { day, task, parent } = props;
  const { save, ...fields } = useDraft(day, task, parent);
  const [deleting, prompt] = useState(false);
  const focus = useTitleFocus();
  const title = task ? '修改任务' : '添加任务';
  const scoped = Boolean(task && task.repeat !== 'none');
  return <form className="today-parent-form" aria-label={title} noValidate
    onSubmit={(event) => { event.preventDefault(); if (!deleting) save(); }}>
    <h3>{title}</h3>
    <fieldset className="today-parent-controls" disabled={parent.busy}>
      <MainFields {...fields} day={day} task={task} focus={focus} sections={props.sections} />
      {(!scoped || fields.draft.scope === 'onward') && <ScheduleFields {...fields} />}
      {scoped && <ScopeFields {...fields} />}
      <Actions {...props} deleting={deleting} prompt={prompt} draft={fields.draft} />
    </fieldset>
    <Feedback parent={parent} />
  </form>;
};
