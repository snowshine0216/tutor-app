import { useEffect, useRef, useState } from 'react';
import type { GradeOption, LearnerProfile } from '@tutor/shared';
import { blurSends, confirmSave, failSave, startField, startSave, type FieldSave } from './field-save';
import { gradePatch, NOTE_HINT, noteError, parseAge, safeGrades, safeProfileValues, textbookError } from './profile-form';

type SaveValue<T> = (value: T) => Promise<boolean | undefined>;
type Props = {
  settings: Partial<LearnerProfile>;
  grades?: readonly GradeOption[];
  onSave: (patch: Partial<LearnerProfile>, field: keyof LearnerProfile) => Promise<boolean | undefined>;
  onError: (field: keyof LearnerProfile, text: string) => void;
};

const SAVE_FAILED = '保存失败';

const useFieldError = (onError: (text: string) => void) => {
  const [error, setError] = useState('');
  const clearError = () => {
    if (!error) return;
    setError('');
    onError('');
  };
  return { error, setError, clearError };
};

const useFieldDraft = (value: string, setError: (error: string) => void) => {
  const edited = useRef(false);
  const [raw, setRaw] = useState(value);
  useEffect(() => {
    if (edited.current) return;
    setRaw(value);
    setError('');
  }, [value, setError]);
  const edit = (next: string) => {
    edited.current = true;
    setRaw(next);
  };
  return { raw, edit, edited };
};

const usePendingSave = <T,>(confirmed: T, onSave: SaveValue<T>, setError: (error: string) => void) => {
  const slot = useRef<FieldSave<T>>(startField(confirmed));
  useEffect(() => {
    if (slot.current.pending === undefined && !slot.current.unconfirmed) slot.current = { ...slot.current, confirmed };
  }, [confirmed]);
  const save = async (value: T) => {
    slot.current = startSave(slot.current, value);
    const saved = await onSave(value);
    if (saved === true) slot.current = confirmSave(slot.current, value, value);
    if (saved !== false) return;
    slot.current = failSave(slot.current, value);
    if (slot.current.unconfirmed) setError(SAVE_FAILED);
  };
  return { slot, save };
};

function useValidatedField<T>(value: T, validate: (raw: string) => { value: T } | { error: string }, onSave: SaveValue<T>, onError: (t: string) => void) {
  const { error, setError, clearError } = useFieldError(onError);
  const { raw, edit, edited } = useFieldDraft(String(value), setError);
  const { slot, save } = usePendingSave(value, onSave, setError);
  const onChange = (next: string) => {
    edit(next);
    if ('value' in validate(next)) clearError();
  };
  const onBlur = () => {
    const res = validate(raw);
    if ('error' in res) { setError(res.error); onError(res.error); return; }
    clearError();
    if (slot.current.pending === res.value) return;
    edited.current = false;
    if (blurSends(slot.current, res.value)) void save(res.value);
  };
  return { raw, error, onChange, onBlur };
}

const checkAge = (raw: string) => {
  const n = parseAge(raw);
  return n === null ? { error: '请输入 5 到 12 的整数' } : { value: n };
};

const checkTextbook = (raw: string) => {
  const err = textbookError(raw);
  return err ? { error: err } : { value: raw.trim() };
};

const checkNote = (raw: string) => {
  const err = noteError(raw);
  return err ? { error: err } : { value: raw.trim() };
};

const ErrorLine = ({ id, error }: { id: string; error: string }) =>
  (error ? <span id={id} className="field-error bad" role="alert">{error}</span> : null);

const AgeInput = ({ value, onSave, onError }: { value: number; onSave: SaveValue<number>; onError: (t: string) => void }) => {
  const f = useValidatedField(value, checkAge, onSave, onError);
  return (
    <label htmlFor="profile-age">年龄
      <input id="profile-age" inputMode="numeric" value={f.raw} aria-invalid={Boolean(f.error)}
        aria-describedby={f.error ? 'profile-age-error' : undefined} onChange={(e) => f.onChange(e.target.value)} onBlur={f.onBlur} />
      <ErrorLine id="profile-age-error" error={f.error} />
    </label>
  );
};

const TextbookInput = ({ value, onSave, onError }: { value: string; onSave: SaveValue<string>; onError: (t: string) => void }) => {
  const f = useValidatedField(value, checkTextbook, onSave, onError);
  return (
    <label htmlFor="profile-textbook">教材
      <input id="profile-textbook" value={f.raw} aria-invalid={Boolean(f.error)}
        aria-describedby={f.error ? 'profile-textbook-error' : undefined} onChange={(e) => f.onChange(e.target.value)} onBlur={f.onBlur} />
      <ErrorLine id="profile-textbook-error" error={f.error} />
    </label>
  );
};

const NoteField = ({ value, onSave, onError }: { value: string; onSave: SaveValue<string>; onError: (t: string) => void }) => {
  const f = useValidatedField(value, checkNote, onSave, onError);
  return (
    <div className="profile-note">
      <label htmlFor="learner-note">老师要知道的事</label>
      <textarea id="learner-note" rows={3} value={f.raw} aria-invalid={Boolean(f.error)}
        aria-describedby={f.error ? 'learner-note-error learner-note-hint' : 'learner-note-hint'}
        onChange={(e) => f.onChange(e.target.value)} onBlur={f.onBlur} />
      <ErrorLine id="learner-note-error" error={f.error} />
      <p id="learner-note-hint" className="note">{NOTE_HINT}</p>
    </div>
  );
};

const GradeSelect = ({ list, value, onSave, onError }: { list: readonly GradeOption[]; value: string; onSave: SaveValue<string>; onError: (text: string) => void }) => {
  const { error, setError, clearError } = useFieldError(onError);
  const { save } = usePendingSave(value, onSave, setError);
  const change = (id: string) => {
    clearError();
    void save(id);
  };
  return (
    <label>年级
      <select value={value} aria-invalid={Boolean(error)} aria-describedby={error ? 'profile-grade-error' : undefined}
        onChange={(e) => { void change(e.target.value); }}>
        {list.map((g) => <option key={g.id} value={g.id}>{g.label.zh}</option>)}
      </select>
      <ErrorLine id="profile-grade-error" error={error} />
    </label>
  );
};

const useTypedAge = (onSave: Props['onSave']) => {
  const typed = useRef({ pending: 0, saved: false, refused: false });
  const saveAge = async (age: number) => {
    typed.current = { ...typed.current, pending: typed.current.pending + 1 };
    const saved = await onSave({ age }, 'age');
    typed.current = { ...typed.current, pending: typed.current.pending - 1, saved: typed.current.saved || saved === true };
    return saved;
  };
  const setAgeRefused = (refused: boolean) => { typed.current = { ...typed.current, refused }; };
  const ageTyped = () => typed.current.pending > 0 || typed.current.saved || typed.current.refused;
  return { ageTyped, saveAge, setAgeRefused };
};

export const ProfileFields = ({ settings, grades, onSave, onError }: Props) => {
  const list = safeGrades(grades);
  const p = safeProfileValues(settings, list);
  const { ageTyped, saveAge, setAgeRefused } = useTypedAge(onSave);
  const changeGrade = (grade: string) => onSave(gradePatch(grade, list, p.grade, p.age, ageTyped()), 'grade');
  return (
    <>
      <div className="row profile-row">
        <GradeSelect list={list} value={p.grade} onSave={changeGrade} onError={(text) => onError('grade', text)} />
        <AgeInput value={p.age} onSave={saveAge} onError={(text) => { setAgeRefused(Boolean(text)); onError('age', text); }} />
        <TextbookInput value={p.textbook} onSave={(textbook) => onSave({ textbook }, 'textbook')} onError={(text) => onError('textbook', text)} />
      </div>
      <NoteField value={p.learnerNote} onSave={(learnerNote) => onSave({ learnerNote }, 'learnerNote')} onError={(text) => onError('learnerNote', text)} />
    </>
  );
};
