// T107 C1 · figure.attach binding state: reorder, edit, cache and the save-races-upload cases (pure reducer).
// Slots are keyed by the server-issued occurrence id (T107 review #3); the printed n and part are display data.
import { describe, expect, it } from 'vitest';
import type { VisualOccurrence } from '@tutor/shared';
import { bindingFor, blockers, emptyBindings, reduceBindings, slotKey, withFigures, type Action, type Bindings } from './binding';

const region = { x: 0.1, y: 0.1, w: 0.4, h: 0.4 };
const diagram = (occ: number, part = ''): VisualOccurrence => ({ occ, n: occ, part, figure: { kind: 'diagram', regions: [region] } });
const uncertain = (occ: number): VisualOccurrence => ({ occ, n: occ, part: '', figure: { kind: 'uncertain' } });
const run = (actions: Action[], from: Bindings = emptyBindings): Bindings => actions.reduce(reduceBindings, from);
const scope = (s: string, occ: VisualOccurrence[]): Action => ({ type: 'scope', scope: s, occurrences: occ });
const start = (occ: number, token: number): Action => ({ type: 'start', key: slotKey(occ), token, region });
const done = (occ: number, token: number, ref: string): Action => ({ type: 'done', key: slotKey(occ), token, ref, preview: 'data:image/jpeg;base64,AA' });
const fail = (occ: number, token: number): Action => ({ type: 'fail', key: slotKey(occ), token });
const refOf = (g: ReturnType<typeof bindingFor>) => (g && 'ref' in g ? g.ref : g);

describe('T107 C1 figure binding state', () => {
  it('a diagram proposes its region, an uncertain figure is a known gap, text-only has no slot', () => {
    const s = run([scope('w1', [diagram(1), uncertain(2)])]);
    expect(s.slots[slotKey(1)]).toMatchObject({ status: 'proposed', region });
    expect(s.slots[slotKey(2)]).toMatchObject({ status: 'missing' });
    expect(Object.keys(s.slots)).toHaveLength(2);
  });

  it('multiple figures of one item propose their union as the single crop', () => {
    const s = run([scope('w1', [{ occ: 1, n: 1, part: '', figure: { kind: 'diagram', regions: [{ x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, { x: 0.5, y: 0.5, w: 0.3, h: 0.2 }] } }])]);
    const union = s.slots[slotKey(1)].region!;
    expect([union.x, union.y, union.w, union.h].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0.1, 0.1, 0.7, 0.6]);
  });

  it('a staged crop is sent as a ref keyed by occurrence, whatever order the questions are saved in', () => {
    const s = run([scope('w1', [diagram(1), diagram(3), diagram(2, '(1)')]), start(1, 1), done(1, 1, 'fig_a'), start(3, 2), done(3, 2, 'fig_c'), start(2, 3), done(2, 3, 'fig_b')]);
    for (const order of [[1, 3, 2], [3, 2, 1], [2, 1, 3]]) {
      expect(order.map((occ) => refOf(bindingFor(s, { occ })))).toEqual(order.map((occ) => ({ 1: 'fig_a', 2: 'fig_b', 3: 'fig_c' })[occ]));
    }
    expect(bindingFor(s, { occ: 9 })).toBeUndefined(); // an occurrence with no slot never borrows the neighbour's image
  });

  it('an edited reading or a cached re-grade of the same worksheet keeps the staged ref', () => {
    const staged = run([scope('w1', [diagram(1)]), start(1, 1), done(1, 1, 'fig_a')]);
    const again = reduceBindings(staged, scope('w1', [diagram(1)]));
    expect(again).toEqual(staged);
    expect(bindingFor(again, { occ: 1 })).toEqual({ ref: 'fig_a', occ: 1 });
  });

  it('a different worksheet starts clean: no ref crosses scopes', () => {
    const staged = run([scope('w1', [diagram(1)]), start(1, 1), done(1, 1, 'fig_a')]);
    const next = reduceBindings(staged, scope('w2', [diagram(1)]));
    expect(next.slots[slotKey(1)]).toMatchObject({ status: 'proposed' });
    expect(bindingFor(next, { occ: 1 })).toBeUndefined();
  });

  it('adjusting the crop drops the old ref until the new crop is staged', () => {
    const s = run([scope('w1', [diagram(1)]), start(1, 1), done(1, 1, 'fig_a'), start(1, 2)]);
    expect(bindingFor(s, { occ: 1 })).toBeUndefined();
    expect(blockers(s).pending).toEqual([slotKey(1)]);
    const staged = reduceBindings(s, done(1, 2, 'fig_b'));
    expect(bindingFor(staged, { occ: 1 })).toEqual({ ref: 'fig_b', occ: 1 });
  });

  describe('a save racing an upload', () => {
    it('stays pending while the upload runs (the save is blocked, never text-only)', () => {
      const s = run([scope('w1', [diagram(1)]), start(1, 1)]);
      expect(blockers(s)).toEqual({ pending: [slotKey(1)], failed: [] });
      expect(bindingFor(s, { occ: 1 })).toBeUndefined();
    });
    it('is ready once the upload completes', () => {
      const s = run([scope('w1', [diagram(1)]), start(1, 1), done(1, 1, 'fig_a')]);
      expect(blockers(s)).toEqual({ pending: [], failed: [] });
    });
    it('is retryable when the upload fails, and the retry can succeed', () => {
      const failed = run([scope('w1', [diagram(1)]), start(1, 1), fail(1, 1)]);
      expect(blockers(failed)).toEqual({ pending: [], failed: [slotKey(1)] });
      const retried = run([start(1, 2), done(1, 2, 'fig_b')], failed);
      expect(bindingFor(retried, { occ: 1 })).toEqual({ ref: 'fig_b', occ: 1 });
    });
    it('a stale upload finishing after a newer one started is ignored', () => {
      const s = run([scope('w1', [diagram(1)]), start(1, 1), start(1, 2), done(1, 1, 'fig_old')]);
      expect(blockers(s).pending).toHaveLength(1);
      expect(bindingFor(run([done(1, 2, 'fig_new')], s), { occ: 1 })).toMatchObject({ ref: 'fig_new' });
    });
    it('a late result after the parent chose "no figure" cannot resurrect a ref', () => {
      const s = run([scope('w1', [diagram(1)]), start(1, 1), { type: 'missing', key: slotKey(1) }, done(1, 1, 'fig_late')]);
      expect(bindingFor(s, { occ: 1 })).toEqual({ missing: true, occ: 1 });
    });
  });

  it('withFigures attaches a ref, {missing:true}, or nothing (text-only) to each attempt by occurrence', () => {
    const s = run([scope('w1', [diagram(1), uncertain(2)]), start(1, 1), done(1, 1, 'fig_a')]);
    const attempts = [{ q: 'a' }, { q: 'b' }, { q: 'c' }, { q: 'd' }];
    const occ = [{ occ: 1 }, { occ: 2 }, { occ: 3 }, undefined];
    expect(withFigures(attempts, occ, s)).toEqual([
      { q: 'a', figure: { ref: 'fig_a', occ: 1 } }, { q: 'b', figure: { missing: true, occ: 2 } }, { q: 'c' }, { q: 'd' },
    ]);
  });
});
