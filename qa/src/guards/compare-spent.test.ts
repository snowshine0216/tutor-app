// Entries already in the base are spent (spec D8): they excuse nothing, stay as written, and retire their keys.
import { describe, expect, it } from 'vitest';
import { between, entry, source } from './compare-fixture';
import { FILE } from './fixture';

const renamed = entry('R1.1', 'R1.1', 'first rename');
const retired = entry('R1.2', null, 'obsolete');
const moved = entry('R1.3', 'R1.4', 'renumbered');
const history = [renamed, retired, moved];
const base = { text: source('t', 'R1.1'), changes: history };
const run = (text: string, changes = history) => between(base, { text, changes });
const title = `R1.1 (${FILE}): changed title without a reviewed change`;
const clean = { problems: [], notes: [] };

describe('BASE: spent change entries', () => {
  it('passes the unchanged control without a note', () => {
    expect(run(source('t', 'R1.1'))).toEqual(clean);
  });
  it('a from=to rename in the base does not excuse the key again, even written twice', () => {
    expect(run(source('new', 'R1.1'))).toEqual({ problems: [title], notes: [] });
    expect(run(source('new', 'R1.1'), [...history, renamed]).problems).toEqual([title]);
  });
  it('a second rename needs its own new entry, beside the spent one', () => {
    expect(run(source('new', 'R1.1'), [...history, entry('R1.1', 'R1.1', 'second rename')])).toEqual(clean);
  });
  it('two new entries for one key are rejected, whatever the base already holds', () => {
    const two = [...history, entry('R1.1', 'R1.1', 'a'), entry('R1.1', 'R1.1', 'b')];
    expect(run(source('new', 'R1.1'), two).problems).toEqual(['R1.1: more than one change entry', title]);
  });
  it.each([
    ['removed', [retired, moved]],
    ['edited', [{ ...renamed, reason: 'rewritten' }, retired, moved]],
  ])('a base entry that is %s is a problem', (_name, changes) => {
    expect(run(source('t', 'R1.1'), changes).problems).toContain('R1.1: a change entry in the base was removed or edited');
  });
  it.each([['removed', 'R1.2'], ['renamed away', 'R1.3']])('a key %s in the base is never declared again', (_name, key) => {
    expect(run(`${source('t', 'R1.1')}\n${source('u', key)}`).problems).toEqual([`${key}: retired in the base, a key is never reused`]);
  });
  it('dropping the entry that retired a key does not free it', () => {
    expect(run(`${source('t', 'R1.1')}\n${source('u', 'R1.2')}`, [renamed, moved]).problems).toContain('R1.2: retired in the base, a key is never reused');
  });
  it('a new renumbering cannot keep the old key declared', () => {
    const got = run(`${source('t', 'R1.1')}\n${source('u', 'R1.9')}`, [...history, entry('R1.1', 'R1.9')]);
    expect(got.problems).toEqual(['R1.1: change entry renames it to R1.9, but the key is still declared']);
  });
  it('reports a change list it cannot read, on either side', () => {
    const got = between({ text: '' }, { text: '', path: 'qa/src/guards/changes.ts' });
    expect(got.problems).toEqual(['qa/src/guards/changes.ts: CHANGES must be a literal array of { from, to, reason, decision }']);
  });
});
