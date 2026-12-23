// T107 review #11: the hook's started-set must not outlive its binding generation (A -> B -> A on one mounted Check).
// The hook runs `handOver` on every state change; here the uploader is replaced by its state effect ('start'), so the
// production reducer and hand-over decide what restages across three grades.
import { describe, expect, it } from 'vitest';
import type { VisualOccurrence } from '@tutor/shared';
import { emptyBindings, handOver, reduceBindings, slotKey, type Bindings, type Slot } from './binding';

const region = { x: 0.1, y: 0.1, w: 0.4, h: 0.4 };
const sheet = (): VisualOccurrence[] => [{ occ: 0, n: 1, part: '', figure: { kind: 'diagram', regions: [region] } }];

type Run = { state: Bindings; staged: number };
// One render of Check after a grade: the scope effect, then the staging effect, repeated until the state settles.
const grade = (s: Bindings, scope: string, started: WeakSet<Slot>, tokens: { n: number }): Run => {
  let state = reduceBindings(s, { type: 'scope', scope, occurrences: sheet() });
  let staged = 0;
  for (let pass = 0; pass < 3; pass += 1) {
    handOver(state, scope, started, (slot, r) => {
      staged += 1;
      state = reduceBindings(state, { type: 'start', key: slotKey(slot.occ), token: (tokens.n += 1), region: r });
    });
  }
  return { state, staged };
};

describe('T107 review #11: restaging after grade A, B, A without unmounting', () => {
  it('the second grade of the identical sheet A uploads again and is not left proposed forever', { meta: { guards: ['R194.1'] } }, () => {
    const [started, tokens] = [new WeakSet<Slot>(), { n: 0 }];
    const a1 = grade(emptyBindings, 'A', started, tokens);
    const b = grade(a1.state, 'B', started, tokens);
    const a2 = grade(b.state, 'A', started, tokens);
    expect([a1.staged, b.staged, a2.staged]).toEqual([1, 1, 1]); // never twice for one slot, never zero for a new generation
    expect(Object.values(a2.state.slots).map((x) => x.status)).toEqual(['staging']);
  });

  it('a slot already handed over is not handed over again while its upload runs (re-render with the same state)', { meta: { guards: ['R194.2'] } }, () => {
    const started = new WeakSet<Slot>();
    const s = reduceBindings(emptyBindings, { type: 'scope', scope: 'A', occurrences: sheet() });
    const calls: number[] = [];
    [1, 2, 3].forEach(() => handOver(s, 'A', started, (slot) => calls.push(slot.occ)));
    expect(calls).toEqual([0]);
  });
});
