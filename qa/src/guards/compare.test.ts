// Criterion BASE: removing, moving, dropping a case or replacing a body fails by key; the unchanged control passes.
import { describe, expect, it } from 'vitest';
import { CHANGES_PATH } from './change-list';
import type { Change } from './changes';
import { compare } from './compare';
import { BOTH, between, entry, source } from './compare-fixture';
import { FILE, meta } from './fixture';

const base = { text: source('t', 'R1.1') };
const run = (text: string, changes: Change[] = [], path = FILE) => between(base, { text, changes, path });
const gone = `R1.1 (${FILE}): `;
const clean = { problems: [], notes: [] };

describe('BASE: comparison with the reviewed base', () => {
  it.each([
    ['removed', '', FILE, `${gone}removed without a reviewed change`],
    ['moved to another test', source('other', 'R1.1'), FILE, `${gone}changed title without a reviewed change`],
    ['moved to another file', source('t', 'R1.1'), 'qa/src/b.test.ts', `${gone}changed file without a reviewed change`],
    ['moved out of its describe', source('t', 'R1.1').replace("'d',", "'e',"), FILE, `${gone}changed describe path without a reviewed change`],
    ['one case dropped', source('t', 'R1.1', "'d a'"), FILE, `${gone}changed cases without a reviewed change`],
    ['body replaced', source('t', 'R1.1', BOTH, 'expect(true).toBe(true);'), FILE, `${gone}none of its base assertions remain (the body was replaced)`],
  ])('%s fails by key', (_name, text, path, problem) => {
    expect(run(text, [], path)).toEqual({ problems: [problem], notes: [] });
    expect(run(source('t', 'R1.1'))).toEqual(clean);
  });

  it('allows reordered cases, reformatting and comments', () => {
    const body = '// kept\n  expect( f() ).toBe(1,)\n  expect(g()).toBe(2)';
    expect(run(source('t', 'R1.1', "'d b', 'd a'", body))).toEqual(clean);
  });

  it('notes a lost assertion without failing, and not a second time as a body change', () => {
    const got = run(source('t', 'R1.1', BOTH, 'expect(f()).toBe(1);'));
    expect(got).toEqual({ problems: [], notes: [`${gone}lost base assertion: expect ( g ( ) ) . toBe ( 2 )`] });
  });

  it('notes one lost assertion when the base held it twice and one copy remains', () => {
    const once = 'expect(f()).toBe(1);';
    expect(between({ text: source('t', 'R1.1', BOTH, `${once} ${once}`) }, { text: source('t', 'R1.1', BOTH, once) }))
      .toEqual({ problems: [], notes: [`${gone}lost base assertion: expect ( f ( ) ) . toBe ( 1 )`] });
  });

  it('names every changed part of a declaration', () => {
    expect(run(source('new', 'R1.1', "'d a'")).problems).toEqual([`${gone}changed title, cases without a reviewed change`]);
  });

  // The second name is the mutator's array placeholder: no case text, not even that one, equals having no list.
  it.each(['d t', 'Stryker was here'])('reports a plain test that gains the case list %s', (name) => {
    const plain = `it('t', ${meta("'R1.1'")}, () => { expect(1).toBe(1); });`;
    const listed = plain.replace("guards: ['R1.1']", `guards: ['R1.1'], cases: ['${name}']`);
    expect(between({ text: plain }, { text: listed }).problems).toEqual([`${gone}changed cases without a reviewed change`]);
  });

  it('reports a base change list it cannot read, marked as the base one', () => {
    const broken = [{ path: CHANGES_PATH, text: 'export const CHANGES = later();' }];
    expect(compare(broken, []).problems)
      .toEqual([`base ${CHANGES_PATH}: CHANGES must be a literal array of { from, to, reason, decision }`]);
  });

  it('reports a base file it cannot read', () => {
    const got = between({ text: "it('t', { meta: { guards: [" }, { text: '' });
    expect(got.problems).toEqual([`base ${FILE}:1: cannot parse a file that mentions guards`]);
  });
});

describe('BASE: reviewed changes', () => {
  it('excuses exactly the key it names', () => {
    const two = { text: `${source('t', 'R1.1')}\n${source('u', 'R1.2')}` };
    expect(between(two, { text: '', changes: [entry('R1.1', null)] }).problems).toEqual([`R1.2 (${FILE}): removed without a reviewed change`]);
  });
  it.each([
    ['removal', '', entry('R1.1', null)],
    ['rename', source('new', 'R1.1'), entry('R1.1', 'R1.1')],
    ['renumber', source('t', 'R1.9'), entry('R1.1', 'R1.9')],
  ])('accepts a reviewed %s', (_name, text, change) => {
    expect(run(text, [change])).toEqual(clean);
  });
  it.each([
    ['an empty reason', entry('R1.1', null, ' '), 'R1.1: change entry needs a reason and a decision'],
    ['an empty decision', entry('R1.1', null, 'why', ''), 'R1.1: change entry needs a reason and a decision'],
    ['a blank decision', entry('R1.1', null, 'why', ' \n '), 'R1.1: change entry needs a reason and a decision'],
    ['a target that does not exist', entry('R1.1', 'R9.9'), 'R1.1: change entry names R9.9, which no guard declares'],
  ])('rejects %s and excuses nothing', (_name, change, problem) => {
    expect(run('', [change]).problems).toEqual([problem, `${gone}removed without a reviewed change`]);
  });
  it('rejects a removal entry for a key that is still declared, and two new entries for one key', () => {
    expect(run(source('t', 'R1.1'), [entry('R1.1', null)]).problems).toEqual(['R1.1: change entry says removed, but the key is still declared']);
    expect(run('', [entry('R1.1', null), entry('R1.1', null)]).problems).toContain('R1.1: more than one change entry');
  });
  it.each([
    ['removes it', entry('R8.8', null)],
    ['names a target no guard declares', entry('R8.8', 'R8.9')],
  ])('only notes a new entry that %s, when the key is not in the base', (_name, change) => {
    expect(run(source('t', 'R1.1'), [change])).toEqual({ problems: [], notes: ['R8.8: change entry for a key the base does not have'] });
  });
});
