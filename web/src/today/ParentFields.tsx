import { useId, type ReactNode, type Ref } from 'react';
import type { Task, TaskSection } from './api';
import { weekdayIndex, weekdayNames } from './days';
import type { FormDraft, FormErrors } from './form';
import { subjects } from './view';

type FieldProps = {
  draft: FormDraft; update: (patch: Partial<FormDraft>) => void; errors: FormErrors; task?: Task;
};

const Field = ({ name, error, children }: { name: string; error?: string; children: (id: string) => ReactNode }) => {
  const id = useId();
  return <div className="today-parent-field">
    <label htmlFor={id}>{name}</label>
    {children(id)}
    {error && <p className="today-parent-error" id={id + '-error'}>{error}</p>}
  </div>;
};

const errorProps = (id: string, error?: string) => ({
  'aria-invalid': error ? true as const : undefined,
  'aria-describedby': error ? id + '-error' : undefined,
});

const StartDate = ({ day, draft, task, update, errors }: FieldProps & { day?: string }) => {
  const shownDay = task && task.repeat !== 'none' && draft.repeat === 'none' && day ? day : draft.startDay;
  return <Field name={draft.repeat === 'none' ? '哪一天' : '从哪天起'} error={errors.startDay}>{(id) =>
    <input id={id} {...errorProps(id, errors.startDay)} type="date" max="2099-12-31" disabled={Boolean(task)}
      value={shownDay} onChange={(e) => {
        const startDay = e.target.value;
        update({ startDay, ...(startDay && draft.repeat !== 'weekly' ? { weekdays: [weekdayIndex(startDay) + 1] } : {}) });
      }} />}
  </Field>;
};

const SectionSelect = ({ sections, draft, update }: { sections?: readonly TaskSection[]; draft: FormDraft; update: FieldProps['update'] }) => {
  if (!sections) return null;
  return <Field name="分区">{(id) => <select id={id} value={draft.sectionId ?? ''}
    onChange={(e) => update({ sectionId: e.target.value || null })}>
    <option value="">待完成（默认）</option>
    {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
  </select>}</Field>;
};

export const MainFields = ({ day, draft, errors, update, task, focus, sections }: FieldProps & {
  day?: string; focus: Ref<HTMLInputElement>; sections?: readonly TaskSection[];
}) => (
  <>
    <Field name="任务" error={errors.title}>{(id) =>
      <input id={id} {...errorProps(id, errors.title)} ref={focus} required maxLength={60}
        placeholder="例如：口算练习 1 页" value={draft.title} onChange={(e) => update({ title: e.target.value })} />}
    </Field>
    <Field name="说明（可不填）" error={errors.detail}>{(id) =>
      <input id={id} {...errorProps(id, errors.detail)} maxLength={200}
        value={draft.detail} onChange={(e) => update({ detail: e.target.value })} />}
    </Field>
    <div className="today-form-columns">
      <Field name="科目">{(id) => <select id={id} value={draft.subject}
        onChange={(e) => update({ subject: e.target.value as Task['subject'] })}>
        {Object.entries(subjects).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>}</Field>
      <SectionSelect sections={sections} draft={draft} update={update} />
      <StartDate day={day} draft={draft} task={task} update={update} errors={errors} />
    </div>
  </>
);

const repeatNames = { none: '不重复', daily: '每天', weekdays: '周一到周五', weekly: '每周' } as const;
const scopeNames = { day: '只改这一天', onward: '这天和以后' } as const;

const Pick = ({ selected, choose, children }: { selected: boolean; choose: () => void; children: ReactNode }) =>
  <button type="button" className="today-pick" aria-pressed={selected} onClick={choose}>{children}</button>;

export const ScopeFields = ({ draft, update }: FieldProps) => (
  <fieldset className="today-field">
    <legend>改哪些天？</legend>
    <div className="today-row">
      {(['day', 'onward'] as const).map((scope) => <Pick key={scope} selected={draft.scope === scope}
        choose={() => update({ scope })}>{scopeNames[scope]}</Pick>)}
    </div>
    <p className="today-summary">以前的记录不会变。</p>
  </fieldset>
);

const toggleWeekday = (days: number[], day: number) => days.includes(day)
  ? days.filter((value) => value !== day) : [...days, day];

const Weekday = ({ draft, update, errors }: FieldProps) => {
  const id = useId();
  return <fieldset className="today-field" aria-label="每周哪几天" aria-describedby={errors.weekdays ? id : undefined}>
    <div className="today-row">
      {weekdayNames.map((name, i) => <Pick key={name} selected={draft.weekdays.includes(i + 1)}
        choose={() => update({ weekdays: toggleWeekday(draft.weekdays, i + 1) })}>周{name}</Pick>)}
    </div>
    {errors.weekdays && <p className="today-parent-error" id={id}>{errors.weekdays}</p>}
  </fieldset>;
};

export const ScheduleFields = (props: FieldProps) => (
  <>
    <fieldset className="today-field">
      <legend>重复</legend>
      <div className="today-row">
        {(['none', 'daily', 'weekdays', 'weekly'] as const).map((repeat) =>
          <Pick key={repeat} selected={props.draft.repeat === repeat} choose={() => props.update({ repeat })}>
            {repeatNames[repeat]}
          </Pick>)}
      </div>
    </fieldset>
    {props.draft.repeat === 'weekly' && <Weekday {...props} />}
    {props.draft.repeat !== 'none' && <Field name="到哪天为止（可不填）" error={props.errors.endDay}>{(id) =>
      <input id={id} {...errorProps(id, props.errors.endDay)} type="date" max="2099-12-31" value={props.draft.endDay}
        onChange={(e) => props.update({ endDay: e.target.value })} />}
    </Field>}
  </>
);
