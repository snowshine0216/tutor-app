// T107 review #3: a printed question number is not an occurrence id. Two sections may both print "1." with no part, and a
// visual item may have no number at all; each still owns exactly one slot, keyed by the server-issued occurrence id.
import { describe, expect, it } from 'vitest';
import type { VisualOccurrence } from '@tutor/shared';
import { bindingFor, reduceBindings, emptyBindings, slotKey, type Action, type Bindings } from './binding';

const region = { x: 0.1, y: 0.1, w: 0.4, h: 0.4 };
const withDiagram = (occ: number, n = 1): VisualOccurrence => ({ occ, n, part: '', figure: { kind: 'diagram', regions: [region] } });
const uncertain = (occ: number, n = 1): VisualOccurrence => ({ occ, n, part: '', figure: { kind: 'uncertain' } });
const run = (actions: Action[], from: Bindings = emptyBindings): Bindings => actions.reduce(reduceBindings, from);

describe('T107 review #3: occurrence id, not n + part, owns a figure slot', () => {
  it('two sections that both print question 1 keep two slots: one diagram, one uncertain', { meta: { guards: ['R192.2'] } }, () => {
    const s = run([{ type: 'scope', scope: 'w', occurrences: [withDiagram(0), uncertain(1)] }]);
    expect(Object.keys(s.slots)).toHaveLength(2);
    expect(bindingFor(s, { occ: 0 })).toBeUndefined(); // still uploading
    expect(bindingFor(s, { occ: 1 })).toEqual({ missing: true, occ: 1 });
  });

  it('reversing the section order never gives both attempts the diagram', { meta: { guards: ['R192.3'] } }, () => {
    const staged = (order: VisualOccurrence[]) => {
      const s = run([{ type: 'scope', scope: 'w', occurrences: order }]);
      return run([{ type: 'start', key: slotKey(0), token: 1, region }, { type: 'done', key: slotKey(0), token: 1, ref: 'fig_a' }], s);
    };
    for (const order of [[withDiagram(0), uncertain(1)], [uncertain(1), withDiagram(0)]]) {
      const s = staged(order);
      expect(bindingFor(s, { occ: 0 })).toEqual({ ref: 'fig_a', occ: 0 });
      expect(bindingFor(s, { occ: 1 })).toEqual({ missing: true, occ: 1 });
    }
  });

  it('a visual item with no printed number still owns a slot', { meta: { guards: ['R192.4'] } }, () => {
    const s = run([{ type: 'scope', scope: 'w', occurrences: [{ occ: 4, part: '', figure: { kind: 'uncertain' } }] }]);
    expect(Object.keys(s.slots)).toHaveLength(1);
    expect(bindingFor(s, { occ: 4 })).toEqual({ missing: true, occ: 4 });
  });
});
