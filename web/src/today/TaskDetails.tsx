import { useId, useRef } from 'react';
import { NoteVoice } from '../dictation/useDictation';
import type { Task } from './api';
import { minutesValue, type Entry, type TextField } from './saving';
import { difficulties } from './view';
import { TaskPhotos, type TaskPhotoControls } from './TaskPhotos';
import type { WriteActions } from './writes';

type DetailsProps = { task: Task; entry?: Entry; actions: WriteActions; photo?: TaskPhotoControls };

export const typingEvents = (field: TextField, actions: WriteActions, composing: { current: boolean }) => ({
  onCompositionStart: () => { composing.current = true; actions.compose(field); },
  onCompositionEnd: (event: React.CompositionEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    composing.current = false;
    actions.type(field, event.currentTarget.value);
  },
  onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    actions.type(field, event.currentTarget.value, composing.current),
  onBlur: () => actions.flush(field),
});

const useTyping = (field: TextField, actions: WriteActions) => {
  const composing = useRef(false);
  return typingEvents(field, actions, composing);
};

const Minutes = ({ task, entry, actions }: DetailsProps) => {
  const input = useTyping('minutes', actions);
  const errorId = useId();
  const raw = entry?.rawMinutes;
  const invalid = raw !== undefined && minutesValue(raw) === undefined;
  const composing = entry?.held.minutes?.startsWith('composition');
  const text = raw !== undefined && (invalid || composing || entry?.held.minutes === 'draft' || minutesValue(raw) === task.minutes) ? raw : String(task.minutes ?? '');
  return <fieldset className="today-field" disabled={entry?.status === 'gone-note'}>
    <legend>用了多久？</legend>
    <div className="today-row">
      {[10, 20, 30, 45].map((minutes) => <button key={minutes} type="button" className="today-pick"
        aria-pressed={task.minutes === minutes} onClick={() => actions.set({ minutes })}>{minutes} 分钟</button>)}
      <input {...input} className="today-minutes" type="text" inputMode="numeric" aria-label="用时（分钟）"
        placeholder="分钟" value={text} aria-invalid={invalid && !composing ? true : undefined}
        aria-describedby={invalid && !composing ? errorId : undefined} />
    </div>
    {invalid && !composing && <p className="today-error" id={errorId}>请填 1 到 600 的整数。</p>}
  </fieldset>;
};

const choices = [{ key: 'easy', emoji: '😊' }, { key: 'right', emoji: '🙂' }, { key: 'hard', emoji: '🤔' }] as const;

const Difficulty = ({ task, entry, actions }: DetailsProps) => (
  <fieldset className="today-field" disabled={entry?.status === 'gone-note'}>
    <legend>难不难？</legend>
    <div className="today-row">
      {choices.map(({ key, emoji }) => <button key={key} type="button" className="today-pick"
        aria-pressed={task.difficulty === key} onClick={() => actions.set({ difficulty: task.difficulty === key ? null : key })}>
        {emoji} {difficulties[key]}
      </button>)}
    </div>
  </fieldset>
);

const Note = ({ task, actions }: DetailsProps) => {
  const id = useId();
  const input = useTyping('note', actions);
  return <div>
    <label className="today-field-label" htmlFor={id}>备注</label>
    <textarea {...input} id={id} className="today-note-input" maxLength={1000} rows={2}
      placeholder="想说什么都可以" value={task.note} />
    <NoteVoice taskId={task.id} />
  </div>;
};

export const TaskDetails = (props: DetailsProps) => (
  <div className="today-details">
    <Minutes {...props} />
    <Difficulty {...props} />
    <Note {...props} />
    {props.photo && <TaskPhotos task={props.task} entry={props.entry} controls={props.photo} />}
  </div>
);
