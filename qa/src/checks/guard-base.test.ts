// C5 and C8 on code guards. Declarations live in strings, so this file declares only its own.
import { describe, expect, it } from 'vitest';
import { commentCheck } from './comments';
import { correctionsCheck } from './corrections';
import { CHECKS, runEach } from './index';
import type { BaseSnapshot, SourceFile } from './types';

const A = 'qa/src/a.test.ts';
const guarded = (key: string, title = 'keeps it', body = 'expect(f()).toBe(1);'): string =>
  `it('${title}', { meta: { guards: ['${key}'] } }, () => { ${body} });`;
const file = (path: string, ...lines: string[]): SourceFile => ({ path, text: lines.join('\n') });
const base = (...tree: SourceFile[]): BaseSnapshot => ({ rev: 'abc', files: new Map(), tree });
const c5 = correctionsCheck(['C4']);
const run = (candidate: SourceFile[], was?: BaseSnapshot, note?: (n: string) => void) => c5.run(candidate, was, note);
const messages = (candidate: SourceFile[], was?: BaseSnapshot) => run(candidate, was).map((x) => x.message);

const ledger = file('docs/qa/corrections.md', '## Rules and enforcers', `| R1 | d | m | test | test: ${A} :: keeps it |`);
const bindings = file('qa/correction-cases.json', JSON.stringify([{ id: 'R1', ref: `test: ${A} :: keeps it`, names: ['keeps it'] }]));

describe('C5: what the reviewed base guarded is still guarded', () => {
  it('fails when a guard and its test are removed together, although the ledger is edited to match', { meta: { guards: ['R253.1'] } }, () => {
    const emptied = file('docs/qa/corrections.md', '## Rules and enforcers');
    expect(messages([emptied, file(A, '')], base(file(A, guarded('R1.1'))))).toEqual([`R1.1 (${A}): removed without a reviewed change`]);
  });

  it('owes the rows of a base that has the ledger and no guards', () => {
    const was = base(ledger, bindings, file(A, "it('keeps it', () => { expect(1).toBe(1); });"));
    expect(messages([file(A, guarded('R1.1'))], was)).toEqual([]);
    expect(messages([file(A, "it('keeps it', () => { expect(1).toBe(1); });")], was)).toEqual([`R1 ${A} :: keeps it: no guard of R1 declares it`]);
  });

  it('is UNPROVEN without a resolvable base, and no qa-allow marker can silence a finding', () => {
    const found = run([file(A, guarded('R1.1'))]);
    expect(found.map((x) => [x.check, x.integrity, x.message.split(':')[0]])).toEqual([['C5', true, 'UNPROVEN']]);
  });

  it('reports the extraction problems of the candidate by key and file', () => {
    const found = run([file(A, guarded('R1.1'), guarded('R1.1', 'twice'))], base());
    expect(found.map((x) => [x.path, x.line, x.message])).toEqual([[A, 2, `R1.1: duplicate key, also declared at ${A}:1`]]);
  });

  it('names a declaration that has no key', () => {
    expect(messages([file(A, 'const x = { meta: { guards: 1 } };')], base())).toEqual(['guard: guard metadata on something that is not a recognized test or check']);
  });

  it('fails a guard on a check that is not registered', () => {
    const rogue = file('qa/src/checks/rogue.ts', "export const rogue = { id: 'C99', guards: ['R1.1'], run: (files) => find(files) };");
    expect(messages([rogue], base())).toEqual(['R1.1: check C99 is not a registered check']);
  });

  it('gives a changed body to the reviewer as a note, not a failure', () => {
    const notes: string[] = [];
    const now = file(A, guarded('R1.1', 'keeps it', 'f(); expect(f()).toBe(1);'));
    expect(run([now], base(file(A, guarded('R1.1'))), (n) => notes.push(n))).toEqual([]);
    expect(notes).toEqual([`R1.1 (${A}): body changed`]);
    expect(run([now], base(file(A, guarded('R1.1'))))).toEqual([]);
  });
});

describe('C8: a cited correction is one that a guard declares', () => {
  const comment = file('web/src/a.ts', '// for now the cache stays off (R7)');

  it('accepts a declared number, also one declared in the tests of a check', { meta: { guards: ['R253.2'] } }, () => {
    expect(commentCheck.run([comment, file(A, guarded('R7.1'))])).toEqual([]);
    expect(commentCheck.run([comment, file('qa/src/checks/x.test.ts', guarded('R7.2'))])).toEqual([]);
  });

  it('rejects a number only the ledger has, and does not scan the fixtures of the check tests', () => {
    const row = file('docs/qa/corrections.md', '| R7 | smoke | x | eval | planned: T49 |');
    const holder = file('qa/src/checks/x.test.ts', '// for now, a fixture');
    expect(commentCheck.run([row, comment, holder]).map((x) => x.path)).toEqual(['web/src/a.ts']);
  });
});

describe('C5 identity', () => {
  it('is C5, and every finding is a C5 finding', () => {
    expect(c5.id).toBe('C5');
    expect(c5.title).toBe('Every correction the reviewed base guarded is still guarded in code');
    expect(run([file(A, '')], base(file(A, guarded('R1.1')))).map((x) => x.check)).toEqual(['C5']);
  });
});

describe('the runner gives C5 and C8 what they read', () => {
  const holder = file('qa/src/checks/x.test.ts', guarded('R7.1'));
  const cites = file('web/src/a.ts', '// for now, see R7');
  const ran = (now: SourceFile[], was: SourceFile[], note?: (id: string, text: string) => void) =>
    runEach(CHECKS, now, base(...was), note).filter((r) => r.id === 'C5' || r.id === 'C8').flatMap((r) => r.findings);

  it('sees the guards of the check tests, the base, and forwards each note with its check', () => {
    const notes: string[] = [];
    expect(ran([holder, cites], [holder], (id, text) => notes.push(`${id} ${text}`))).toEqual([]);
    const rewritten = file(holder.path, guarded('R7.1', 'keeps it', 'f(); expect(f()).toBe(1);'));
    expect(ran([rewritten], [holder], (id, text) => notes.push(`${id} ${text}`))).toEqual([]);
    expect(notes).toEqual([`C5 R7.1 (${holder.path}): body changed`]);
    expect(ran([rewritten], [holder])).toEqual([]);
  });
});
