// S4's comparison as a pure function; hooks/pre-commit-guards.test.ts runs the same rule through the real hook.
import { describe, expect, it } from 'vitest';
import { classifyStaged } from '../guard';
import { CHANGES_PATH } from './change-list';
import { guardDrift } from './drift';
import { FILE, meta, testSource } from './fixture';

const B = 'qa/src/b.test.ts';
const at = (path: string, text: string) => [{ path, text }];
const one = at(FILE, testSource('keeps it', "'R1.1'"));
const other = at(B, testSource('new one', "'R2.1'"));
const entry = (reason: string) => `{ from: 'R1.1', to: null, reason: '${reason}', decision: 'd' }`;
const list = (...entries: string[]) => at(CHANGES_PATH, `export const CHANGES = [${entries.join(', ')}];`);
const removed = [{ path: FILE, what: 'removes or changes the guard R1.1', entry: false }];
const whats = (...args: Parameters<typeof guardDrift>) => guardDrift(...args).map((d) => d.what);

describe('guard declarations a staged change removes or edits', () => {
  it('reports a removed, moved or edited declaration, and nothing for an added or rewritten one', () => {
    expect(guardDrift([], one)).toEqual(removed);
    expect(guardDrift(at(B, one[0].text), one)).toEqual(removed);
    expect(guardDrift(at(FILE, testSource('renamed', "'R1.1'")), one)).toEqual(removed);
    expect(guardDrift([...at(FILE, testSource('keeps it', "'R1.1'", 'expect(2).toBe(2);')), ...other], one)).toEqual([]);
  });

  it('ignores the order of the declared cases', () => {
    const cases = (list: string) => at(FILE, `it('rows', ${meta("'R1.1'", `, cases: [${list}]`)}, () => { expect(1).toBe(1); });`);
    expect(guardDrift(cases("'b', 'a'"), cases("'a', 'b'"))).toEqual([]);
    expect(guardDrift(cases("'a'"), cases("'a', 'b'"))).toHaveLength(1);
  });

  it('reports every added, removed or unreadable change entry', () => {
    expect(guardDrift(list(entry('r')), list())).toEqual([{ path: CHANGES_PATH, what: expect.stringContaining('change entry'), entry: true }]);
    expect(guardDrift(list(), list(entry('r')))).toHaveLength(1);
    expect(guardDrift(list(entry('s')), list(entry('r')))).toHaveLength(2);
    expect(whats(at(CHANGES_PATH, 'export const CHANGES = load();'), list())).toEqual([expect.stringContaining('literal array')]);
  });
});

describe('guard declarations in a merge', () => {
  const both = [...one, ...other];

  it('accepts what one parent did itself', () => {
    expect(guardDrift([], one, { theirs: [], base: one })).toEqual([]);
    expect(guardDrift([], [], { theirs: one, base: one })).toEqual([]);
    expect(guardDrift(list(entry('r')), list(), { theirs: list(entry('r')), base: list() })).toEqual([]);
    expect(guardDrift(both, one, { theirs: other, base: [] })).toEqual([]);
  });

  it('reports what only the resolution did', () => {
    expect(whats(one, one, { theirs: other, base: [] })).toEqual(['removes or changes the guard R2.1']);
    expect(whats(one, both, { theirs: one, base: one })).toEqual(['removes or changes the guard R2.1']);
    expect(whats([], one, { theirs: one, base: one })).toEqual(['removes or changes the guard R1.1']);
    expect(whats(list(entry('r')), list(), { theirs: list(), base: list() })).toHaveLength(1);
  });

  it('is an S4 finding that the parent can approve', () => {
    const staged = { paths: [], deleted: [], added: [], removed: [], drifted: removed };
    expect(classifyStaged(staged, false)).toEqual([{ rule: 'S4', path: FILE, reason: expect.stringMatching(/goalposts.*This commit removes or changes the guard R1\.1\./) }]);
    expect(classifyStaged(staged, true)).toEqual([]);
  });
});
