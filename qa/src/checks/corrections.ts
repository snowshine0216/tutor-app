// C5: every correction in the docs/qa/corrections.md "Rules and enforcers" table has an enforcer that exists and runs (QD7).
import type { Check, Finding, SourceFile } from './types';

export type LedgerRow = { id: string; line: number; level: string; enforcers: string[] };

export const LEDGER_FILE = 'docs/qa/corrections.md';
const TODO_FILE = 'tasks/todo-qa.md';
const HEADING = '## Rules and enforcers';

const cells = (line: string) => line.split('|').slice(1, -1).map((c) => c.trim());

export const parseLedger = (text: string): LedgerRow[] => text.split('\n').flatMap((line, i) => {
  if (!/^\|\s*R\d+\s*\|/.test(line)) return [];
  const [id, , , level, enforcer = ''] = cells(line);
  return [{ id, line: i + 1, level, enforcers: enforcer.split(';').map((e) => e.trim()).filter(Boolean) }];
});

// Code without its comments: a test name left in a comment is not a test that runs (T57 X12-11). A `//` right after
// a colon or a quote is part of a string (http://), so it stays.
const withoutComments = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

type Ctx = { checkIds: readonly string[]; byPath: ReadonlyMap<string, string>; todo: string };

// Returns why the enforcer does not hold, or null when it does.
const problemOf = (e: string, ctx: Ctx): string | null => {
  if (/^C\d+$/.test(e)) return ctx.checkIds.includes(e) ? null : `check ${e} does not exist in qa/src/checks`;
  const test = e.match(/^test:\s*(\S+)\s*::\s*(.+)$/);
  if (test) return withoutComments(ctx.byPath.get(test[1]) ?? '').includes(test[2]) ? null : `test "${test[2]}" not found in ${test[1]}`;
  const planned = e.match(/^planned:\s*(T\d+)$/);
  if (planned) {
    const t = planned[1];
    if (ctx.todo.includes(`- [ ] **${t} `)) return null;
    return ctx.todo.includes(`- [x] **${t} `) ? `${t} is done: replace "planned: ${t}" with the real enforcer` : `${t} is not an open task in ${TODO_FILE}`;
  }
  return `unknown enforcer "${e}" (use C<n>, test: <file> :: <name>, or planned: T<n>)`;
};

const rowFindings = (row: LedgerRow, ctx: Ctx): Finding[] => {
  const at = (message: string): Finding => ({ check: 'C5', path: LEDGER_FILE, line: row.line, message: `${row.id}: ${message}` });
  if (row.enforcers.length === 0) return [at('no enforcer; a correction without a check will happen again')];
  return row.enforcers.flatMap((e) => { const p = problemOf(e, ctx); return p ? [at(p)] : []; });
};

export const correctionsCheck = (checkIds: readonly string[]): Check => ({
  id: 'C5',
  title: 'Every correction row in docs/qa/corrections.md has a live enforcer',
  run: (files: readonly SourceFile[]) => {
    const byPath = new Map(files.map((f) => [f.path, f.text] as const));
    const ledger = byPath.get(LEDGER_FILE) ?? '';
    if (!ledger.includes(HEADING)) return [{ check: 'C5', path: LEDGER_FILE, line: 1, message: `add the "${HEADING}" table (see docs/SPEC-qa.md QD7)` }];
    const ctx = { checkIds, byPath, todo: byPath.get(TODO_FILE) ?? '' };
    return parseLedger(ledger).flatMap((row) => rowFindings(row, ctx));
  },
});
