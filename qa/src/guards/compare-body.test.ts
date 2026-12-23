// A weakening that keeps every assertion statement is still shown to the reviewer as `body changed`.
import { describe, expect, it } from 'vitest';
import { between } from './compare-fixture';
import { FILE, meta } from './fixture';

const note = { problems: [], notes: [`R1.1 (${FILE}): body changed`] };
const clean = { problems: [], notes: [] };
const inline = (body: string, head = '() =>') => `it('t', ${meta("'R1.1'")}, ${head} { ${body} });`;
const BASE = 'const x = 1n; expect(f(x)).toBe(1);';
const run = (was: string, now: string) => between({ text: was }, { text: now });

describe('BASE: body changed', () => {
  it.each([
    ['an early return', inline(`return; ${BASE}`)],
    ['swapped setup', inline('const x = 2n; expect(f(x)).toBe(1);')],
    ['an added assertion', inline(`${BASE} expect(g()).toBe(2);`)],
    ['a new parameter', inline(BASE, '(f) =>')],
    ['a guard clause', inline(`if (off) return; ${BASE}`)],
  ])('notes %s', (_name, now) => {
    expect(run(inline(BASE), now)).toEqual(note);
  });

  it('formatting, comments, quotes and trailing commas do not count', () => {
    const now = `it( 't' , ${meta("'R1.1'")} , ( ) => {\n // why\n  const x = 1n\n  /* and */ expect( f(x,) ).toBe(1)\n});`;
    expect(run(inline(BASE), now)).toEqual(clean);
  });

  const byReference = (body: string) => `function check() { ${body} }\nit('t', ${meta("'R1.1'")}, check);`;
  it('compares the body of a callback passed by reference', () => {
    expect(run(byReference(BASE), byReference(`return; ${BASE}`))).toEqual(note);
    expect(run(byReference(BASE), byReference(BASE))).toEqual(clean);
  });
});

it('fails when a base assertion survives only in an unused same-named helper', { meta: { guards: ['R263.2'] } }, () => {
  const other = "it('other', () => { const check = () => {}; check(); });";
  const now = inline(`const check = () => { ${BASE} }; expect(true).toBe(true);`) + other;
  expect(run(inline(BASE), now).problems).toEqual([
    `R1.1 (${FILE}): none of its base assertions remain (the body was replaced)`,
  ]);
});

it('fails when a base assertion survives only in a helper named like a property', { meta: { guards: ['R264.2'] } }, () => {
  const now = inline(`function check() { ${BASE} } void { check: 0 }; expect(true).toBe(true);`);
  expect(run(inline(BASE), now).problems).toEqual([
    `R1.1 (${FILE}): none of its base assertions remain (the body was replaced)`,
  ]);
});

it('fails when a base assertion survives only in an unused named function expression', { meta: { guards: ['R270.2'] } }, () => {
  const now = inline(`const check = function verify() { ${BASE} }; expect(true).toBe(true);`);
  expect(run(inline(BASE), now).problems).toEqual([
    `R1.1 (${FILE}): none of its base assertions remain (the body was replaced)`,
  ]);
  expect(run(inline(BASE), inline(`const check = function verify() { ${BASE} }; check();`)).problems).toEqual([]);
});
