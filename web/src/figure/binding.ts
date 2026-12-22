// figure.attach (web half): one slot per occurrence id, never per printed number or list position. The id is stamped by the
// server when it reads the photo (shared occurrenceIds), so two sections that both print "1.", a reordered focus, grouped
// steps, a cached re-grade and an edited reading each keep their own crop. n and part are display data only. Pure; the hook
// does the I/O.
import { unionRegion, type FigureRegion, type ItemOccurrence, type Orientation, type VisualOccurrence } from '@tutor/shared';

export type FigureBinding = { ref: string; occ: number } | { missing: true; occ: number };
type Status = 'proposed' | 'staging' | 'staged' | 'failed' | 'missing';
export type Slot = { occ: number; n?: number; part: string; status: Status; region?: FigureRegion; orientation?: Orientation; ref?: string; preview?: string; token: number };
export type Bindings = { scope: string; slots: Readonly<Record<string, Slot>> };
export const emptyBindings: Bindings = { scope: '', slots: {} };

export type Action =
  | { type: 'scope'; scope: string; occurrences: readonly VisualOccurrence[] }
  | { type: 'start'; key: string; token: number; region?: FigureRegion }
  | { type: 'done'; key: string; token: number; ref: string; preview?: string }
  | { type: 'fail'; key: string; token: number }
  | { type: 'missing'; key: string };

export const slotKey = (occ: number) => String(occ);

// FIGURES_ENABLED off: no occurrence is visual, so no slot is built, nothing is staged and nothing waits (T108).
export const occurrencesFor = (enabled: boolean, occurrences: readonly VisualOccurrence[]): readonly VisualOccurrence[] =>
  enabled ? occurrences : [];

const fresh = ({ occ, n, part, figure }: VisualOccurrence): Slot => {
  const at = { occ, ...(n === undefined ? {} : { n }), part };
  return figure.kind === 'diagram'
    ? { ...at, status: 'proposed', region: unionRegion(figure.regions), ...(figure.orientation ? { orientation: figure.orientation } : {}), token: 0 }
    : { ...at, status: 'missing', token: 0 };
};

const scoped = (s: Bindings, { scope, occurrences }: Extract<Action, { type: 'scope' }>): Bindings => {
  const keep = s.scope === scope ? s.slots : {};
  return { scope, slots: Object.fromEntries(occurrences.map((o) => [slotKey(o.occ), keep[slotKey(o.occ)] ?? fresh(o)])) };
};

const patch = (s: Bindings, key: string, change: (slot: Slot) => Slot): Bindings =>
  s.slots[key] ? { ...s, slots: { ...s.slots, [key]: change(s.slots[key]) } } : s;
const current = (slot: Slot, token: number) => slot.status === 'staging' && slot.token === token; // a stale result is ignored

export const reduceBindings = (s: Bindings, a: Action): Bindings => {
  switch (a.type) {
    case 'scope': return scoped(s, a);
    case 'start': return patch(s, a.key, (x) => ({ ...x, status: 'staging', token: a.token, region: a.region ?? x.region, ref: undefined, preview: undefined }));
    case 'done': return patch(s, a.key, (x) => (current(x, a.token) ? { ...x, status: 'staged', ref: a.ref, preview: a.preview } : x));
    case 'fail': return patch(s, a.key, (x) => (current(x, a.token) ? { ...x, status: 'failed' } : x));
    case 'missing': return patch(s, a.key, (x) => ({ ...x, status: 'missing', ref: undefined, preview: undefined, token: x.token + 1 }));
  }
};

// Nothing may be saved while a visual question's crop is still uploading or its upload failed.
export const blockers = (s: Bindings): { pending: string[]; failed: string[] } => {
  const keys = (...st: Status[]) => Object.entries(s.slots).filter(([, x]) => st.includes(x.status)).map(([k]) => k);
  return { pending: keys('proposed', 'staging'), failed: keys('failed') };
};

// A known visual question is never saved as complete without its figure: a staged ref, or an explicit {missing:true}.
export const bindingFor = (s: Bindings, { occ }: Pick<ItemOccurrence, 'occ'>): FigureBinding | undefined => {
  const slot = s.slots[slotKey(occ)];
  if (slot?.status === 'staged' && slot.ref) return { ref: slot.ref, occ };
  return slot?.status === 'missing' ? { missing: true, occ } : undefined;
};

export const withFigures = <T extends object>(attempts: readonly T[], occurrences: readonly (Pick<ItemOccurrence, 'occ'> | undefined)[], s: Bindings): (T & { figure?: FigureBinding })[] =>
  attempts.map((a, i) => {
    const occ = occurrences[i];
    const figure = occ && bindingFor(s, occ);
    return figure ? { ...a, figure } : a;
  });

// The proposed crops the hook must hand to the uploader now. `started` holds the slot objects already handed over: a slot
// is a new object whenever the binding state was (re)created for its worksheet, so grading A, B and A again restages A's
// crops, while one slot is never handed over twice between its start and its result (T107 review #11).
const dueSlots = (s: Bindings, scope: string, started: WeakSet<Slot>): Slot[] =>
  s.scope !== scope ? [] : Object.values(s.slots).filter((x) => x.status === 'proposed' && x.region && !started.has(x));

export const handOver = (s: Bindings, scope: string, started: WeakSet<Slot>, upload: (slot: Slot, region: FigureRegion) => void): void =>
  dueSlots(s, scope, started).forEach((slot) => { started.add(slot); upload(slot, slot.region!); });
