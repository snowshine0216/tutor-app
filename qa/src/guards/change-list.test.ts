// The change list is read from text by AST (never imported), so the base's copy reads like the candidate's.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHANGES_PATH, readChangeList } from './change-list';

const list = (body: string) => `export const CHANGES: readonly Change[] = ${body};`;
const unreadable = `${CHANGES_PATH}: CHANGES must be a literal array of { from, to, reason, decision }`;

describe('readChangeList', () => {
  it('reads literal entries, ignoring comments', () => {
    const text = list(`[\n  // why\n  { from: 'R1.1', to: null, reason: 'r', decision: \`d\` },\n  { from: 'R1.2', to: 'R1.3', reason: 'r', decision: 'd' },\n]`);
    expect(readChangeList(text)).toEqual({ problems: [], changes: [
      { from: 'R1.1', to: null, reason: 'r', decision: 'd' }, { from: 'R1.2', to: 'R1.3', reason: 'r', decision: 'd' },
    ] });
  });
  it('reads the real file, and no file is an empty list', () => {
    const real = readFileSync(new URL('./changes.ts', import.meta.url), 'utf8');
    const result = readChangeList(real);
    expect(result.problems).toEqual([]);
    // A key changed again later has a new entry beside its spent one (compare-spent.test.ts); the same entry never stands twice.
    expect(new Set(result.changes.map((c) => JSON.stringify(c))).size).toBe(result.changes.length);
    expect(readChangeList(undefined)).toEqual({ changes: [], problems: [] });
  });
  it.each([
    ['a computed list', list('OTHER')],
    ['a spread', list('[...OTHER]')],
    ['a missing field', list("[{ from: 'R1.1', to: null, reason: 'r' }]")],
    ['a variable field', list("[{ from: KEY, to: null, reason: 'r', decision: 'd' }]")],
    ['no CHANGES export', 'export const OTHER = [];'],
    ['only an inner CHANGES', 'function f() { const CHANGES = []; }'],
    ['a CHANGES that can be reassigned', 'export let CHANGES = [];'],
    ['a file that does not parse', 'export const CHANGES = ['],
  ])('reports %s', (_name, text) => {
    expect(readChangeList(text).problems).toEqual([unreadable]);
  });
});
