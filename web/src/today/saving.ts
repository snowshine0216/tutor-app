import type { Fields, Patch, Task } from './api';

export type TextField = 'minutes' | 'note';
type Hold = 'typing' | 'composition' | 'composition-flush' | 'composition-preset' | 'draft';
type SaveStatus = 'idle' | 'saved' | 'failed' | 'gone' | 'gone-note';
export type Entry = {
  day: string;
  base: Task;
  pending: Patch;
  held: Partial<Record<TextField, Hold>>;
  sent?: Patch;
  rawMinutes?: string;
  status: SaveStatus;
};

const fields = (patch: Patch) => Object.keys(patch) as (keyof Fields)[];
const textFields = ['note', 'minutes'] as const;
const terminal = (entry: Entry) => entry.status === 'gone' || entry.status === 'gone-note';
export const entryFor = (day: string, base: Task): Entry => ({
  day, base, pending: {}, held: {}, status: 'idle',
});
export const overlay = (entry: Entry, base = entry.base): Task => ({ ...base, ...entry.pending });
export const hasPending = (entry: Entry) => fields(entry.pending).length > 0;
export const hasSaveableChanges = (entry: Entry) =>
  fields(entry.pending).some((key) => !textFields.some((field) => field === key && entry.held[field] === 'draft'));

const keepFields = (patch: Patch, keep: (field: keyof Fields) => boolean): Patch =>
  Object.fromEntries(fields(patch).filter(keep).map((field) => [field, patch[field]]));

export const hold = (entry: Entry, field: TextField, mode?: Hold): Entry =>
  ({ ...entry, held: { ...entry.held, [field]: mode } });

export const parkComposition = (entry: Entry): Entry =>
  textFields.reduce((next, field) => {
    const mode = entry.held[field];
    if (mode === 'composition-preset') return hold(next, field);
    return mode?.startsWith('composition') ? hold(next, field, 'draft') : next;
  }, entry);

const release = (mode: Hold | undefined) =>
  mode === 'composition' ? 'composition-flush' : mode === 'typing' ? undefined : mode;

export const flush = (entry: Entry, field?: TextField, retry = false): Entry => {
  if (terminal(entry)) return entry;
  const status = retry && entry.status === 'failed' ? 'idle' : entry.status;
  const changed = textFields.some((key) => (!field || key === field) && release(entry.held[key]) !== entry.held[key]);
  if (!changed && status === entry.status) return entry;
  const held = textFields.reduce((next, key) => ({
    ...next, [key]: !field || key === field ? release(entry.held[key]) : entry.held[key],
  }), entry.held);
  return { ...entry, held, status };
};

export const edit = (entry: Entry, patch: Patch, mode?: Hold): Entry => {
  const pending = { ...entry.pending, ...patch };
  if (entry.status === 'gone') return entry;
  if (entry.status === 'gone-note') return { ...entry, pending: { note: pending.note } };
  const next: Entry = { ...entry, pending, status: 'idle' };
  const held = textFields.reduce((acc, field) => patch[field] === undefined ? acc : hold(acc, field, mode), next);
  return entry.status === 'failed' ? flush(held) : held;
};

export const begin = (entry: Entry): Entry => {
  if (entry.sent || terminal(entry) || entry.status === 'failed') return entry;
  if (textFields.some((key) => entry.held[key]?.startsWith('composition'))) return entry;
  const sent = keepFields(entry.pending, (key) => !textFields.some((field) => field === key && entry.held[field]));
  return fields(sent).length ? { ...entry, sent, status: 'idle' } : entry;
};

export const acknowledge = (entry: Entry, base: Task): Entry => {
  const pending = keepFields(entry.pending, (key) => entry.pending[key] !== entry.sent?.[key]);
  return { ...entry, base, pending, sent: undefined, status: 'saved' };
};

export const failed = (entry: Entry, code: number): Entry => {
  if (code !== 404 && code !== 409) return { ...entry, sent: undefined, status: 'failed' };
  const { note } = entry.pending;
  return {
    ...entry, sent: undefined, held: {}, rawMinutes: undefined,
    pending: note ? { note } : {}, status: note ? 'gone-note' : 'gone',
  };
};

type WeekRequest = { epoch: number };
export const weekDisposition = (request: WeekRequest, active: WeekRequest | undefined, epoch: number) =>
  request !== active ? 'ignore' : request.epoch === epoch ? 'apply' : 'reload';

export const minutesValue = (raw: string): number | null | undefined => {
  if (raw === '') return null;
  if (/[^0-9]/.test(raw)) return undefined;
  const value = Number(raw);
  return value >= 1 && value <= 600 ? value : undefined;
};

export const typeMinutes = (entry: Entry, raw: string, composing: boolean): Entry => {
  const value = composing ? undefined : minutesValue(raw);
  if (value !== undefined) return { ...edit(entry, { minutes: value }, 'typing'), rawMinutes: raw };
  const { minutes, ...other } = entry.pending;
  return { ...hold(entry, 'minutes', composing ? entry.held.minutes ?? 'composition' : undefined), pending: other, rawMinutes: raw };
};
