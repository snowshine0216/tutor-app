import { ERROR_LABELS, SUBJECTS, SUBJECT_LABELS, type Subject } from '@tutor/shared';
import type { AddedKind } from '../api';

const KIND_OPTIONS: readonly [AddedKind, string][] = [
  ['wrong', '错题'],
  ['right', '做对了'],
  ['saved', '只是收藏'],
];

export const KindButtons = ({ value, disabled, onChange }: {
  value: AddedKind; disabled?: boolean; onChange: (kind: AddedKind) => void;
}) => (
  <div className="kind-field" role="group" aria-label="这道题是">
    <span>这道题是</span>
    <div className="choices kind-buttons">
      {KIND_OPTIONS.map(([kind, label]) => (
        <button key={kind} type="button" className="btn sm" disabled={disabled}
          aria-pressed={value === kind} onClick={() => onChange(kind)}>{label}</button>
      ))}
    </div>
  </div>
);

export const SubjectField = ({ value, disabled, onChange }: {
  value: Subject; disabled?: boolean; onChange: (subject: Subject) => void;
}) => (
  <label>科目<select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as Subject)}>
    {SUBJECTS.map((s) => <option key={s} value={s}>{SUBJECT_LABELS[s][0]}</option>)}
  </select></label>
);

export const DayField = ({ label, value, disabled, onChange }: {
  label: string; value: string; disabled?: boolean; onChange: (day: string) => void;
}) => (
  <label>{label}<input type="date" required value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} /></label>
);

export const TextAreaField = ({ label, value, max, rows = 2, required = false, disabled, onChange }: {
  label: string; value: string; max: number; rows?: number; required?: boolean; disabled?: boolean; onChange: (v: string) => void;
}) => (
  <label>{label}<textarea required={required} rows={rows} maxLength={max} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} /></label>
);

export const ErrorTypeField = ({ value, disabled, onChange }: {
  value: string; disabled?: boolean; onChange: (err: string) => void;
}) => (
  <label>错误类型<input maxLength={20} list="error-types" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
    <datalist id="error-types">{Object.entries(ERROR_LABELS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</datalist>
  </label>
);

export const RightSelectField = ({ value, disabled, onChange }: { value: boolean; disabled?: boolean; onChange: (right: boolean) => void }) => (
  <label>对错状态<select value={String(value)} disabled={disabled} onChange={(e) => onChange(e.target.value === 'true')}>
    <option value="true">正确</option><option value="false">错误</option>
  </select></label>
);
