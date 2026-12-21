// figure.attach (web half): one slot per printed-question occurrence (n + part), never per list position, so a reordered
// focus, grouped steps, a cached re-grade and an edited reading all find the same crop. Pure; the hook does the I/O.
import { unionRegion, type FigureRegion, type ItemOccurrence, type Orientation, type VisualOccurrence } from '@tutor/shared';

export type FigureBinding = { ref: string; n: number; part: string } | { missing: true; n: number; part: string };
type Status = 'proposed' | 'staging' | 'staged' | 'failed' | 'missing';
export type Slot = { n: number; part: string; status: Status; region?: FigureRegion; orientation?: Orientation; ref?: string; preview?: string; token: number };
export type Bindings = { scope: string; slots: Readonly<Record<string, Slot>> };
export const emptyBindings: Bindings = { scope: '', slots: {} };

export type Action =
  | { type: 'scope'; scope: string; occurrences: readonly VisualOccurrence[] }
  | { type: 'start'; key: string; token: number; region?: FigureRegion }
  | { type: 'done'; key: string; token: number; ref: string; preview?: string }
  | { type: 'fail'; key: string; token: number }
  | { type: 'missing'; key: string };

export const slotKey = (n: number, part: string) => `${n}|${part}`;

const fresh = ({ n, part, figure }: VisualOccurrence): Slot =>
  figure.kind === 'diagram'
    ? { n, part, status: 'proposed', region: unionRegion(figure.regions), ...(figure.orientation ? { orientation: figure.orientation } : {}), token: 0 }
    : { n, part, status: 'missing', token: 0 };

const scoped = (s: Bindings, { scope, occurrences }: Extract<Action, { type: 'scope' }>): Bindings => {
  const keep = s.scope === scope ? s.slots : {};
  return { scope, slots: Object.fromEntries(occurrences.map((o) => [slotKey(o.n, o.part), keep[slotKey(o.n, o.part)] ?? fresh(o)])) };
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
export const bindingFor = (s: Bindings, occ: ItemOccurrence): FigureBinding | undefined => {
  const slot = s.slots[slotKey(occ.n, occ.part)];
  if (slot?.status === 'staged' && slot.ref) return { ref: slot.ref, n: occ.n, part: occ.part };
  return slot?.status === 'missing' ? { missing: true, n: occ.n, part: occ.part } : undefined;
};

export const withFigures = <T extends object>(attempts: readonly T[], occurrences: readonly (ItemOccurrence | undefined)[], s: Bindings): (T & { figure?: FigureBinding })[] =>
  attempts.map((a, i) => {
    const occ = occurrences[i];
    const figure = occ && bindingFor(s, occ);
    return figure ? { ...a, figure } : a;
  });
