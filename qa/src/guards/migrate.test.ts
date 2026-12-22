import { describe, expect, it } from 'vitest';
import { parseLedger } from '../checks/corrections';
import { extract } from './extract';
import { migrate } from './migrate';
import { A, A_TEXT, BINDINGS, binding, CHECK, FILES, input, LEDGER, ledgerText, ref, RUN } from './migrate-fixture';

const textOf = (path: string, over = input()) => migrate(over).changed.find((f) => f.path === path)?.text ?? '';
const after = () => {
  const { changed } = migrate(input());
  return FILES.map((f) => changed.find((c) => c.path === f.path) ?? f);
};

describe('migrate writes the ledger onto the bound tests and checks', () => {
  it('numbers keys per correction in ledger order, one per declaration, and reads back without a problem', () => {
    const { guards, problems } = extract(after());
    expect(problems).toEqual([]);
    expect(guards.map((g) => `${g.key} ${g.title}`).sort()).toEqual([
      'R1.1 C7', 'R1.2 plain', 'R2.1 plain', 'R2.2 slow', 'R2.3 retried', 'R3.1 row %s', 'R3.2 helped',
    ]);
  });

  it('keeps all other text, and merges with a numeric timeout and an options object', () => {
    const text = textOf(A).split('\n');
    expect(text[1]).toBe("  it('plain', { meta: { guards: ['R1.2', 'R2.1'] } }, () => { expect(1).toBe(1); }); // kept   as  is");
    expect(text[2]).toBe("  it('slow', { meta: { guards: ['R2.2'] }, timeout: 30_000 }, async () => { expect(1).toBe(1); });");
    expect(text[3]).toBe("  it('retried', { meta: { guards: ['R2.3'] }, retry: 2 }, () => { expect(1).toBe(1); });");
    expect(text).toHaveLength(A_TEXT.split('\n').length);
    expect(textOf(CHECK)).toContain("id: 'C7', guards: ['R1.1'], title: 'a'");
  });

  it('declares every run row of a parameterized test and reports the rows the ledger does not bind', () => {
    expect(textOf(A)).toContain("('row %s', { meta: { guards: ['R3.1'], cases: ['outer row x', 'outer row y'] } }, (v)");
    expect(migrate(input()).siblings).toEqual([`R3.1 ${A}: outer row x`]);
  });
});

describe('migrate is rerunnable', () => {
  it('changes nothing the second time', () => {
    expect(migrate(input()).changed).toHaveLength(2);
    expect(migrate(input({ files: after() }))).toMatchObject({ changed: [], problems: [] });
  });

  it('keeps existing numbers and gives a later row the next free one', () => {
    const later = ledgerText(
      ['R1', 'C7', ref('plain')], ['R2', ref('helped'), ref('plain'), ref('slow'), ref('retried')], ['R3', ref('row'), ref('helped')],
    );
    const bindings = [...BINDINGS, binding('R2', 'helped', 'helped')];
    const text = textOf(A, input({ files: after(), ledger: parseLedger(later), bindings }));
    expect(text).toContain("it('helped', { meta: { guards: ['R3.2', 'R2.4'] } }, check);");
    expect(text).toContain("guards: ['R1.2', 'R2.1']");
  });

  it('never reuses a number that a change entry retired', () => {
    const changes = { path: 'qa/src/guards/changes.ts', text: "export const CHANGES = [{ from: 'R3.7', to: null, reason: 'r', decision: 'd' }];" };
    expect(textOf(A, input({ files: [...FILES, changes] }))).toContain("guards: ['R3.8'], cases:");
  });
});

describe('migrate reports what it cannot annotate, and then changes nothing', () => {
  it.each([
    ['a bound case the run does not have', { run: RUN.filter((r) => r.name !== 'outer plain') }, 'no run row'],
    ['a citation without a binding', { bindings: BINDINGS.slice(1) }, 'expected one binding'],
    ['a check nobody declares', { ledger: parseLedger(ledgerText(['R1', 'C9'])) }, 'no check object with id C9'],
    ['a test without an assertion', { files: [{ path: A, text: A_TEXT.replace('expect(1).toBe(1); }); // kept', '}); // kept') }, FILES[1]] }, 'no assertion'],
  ])('%s', (_, over, message) => {
    const result = migrate(input(over));
    expect(result.problems.join('\n')).toContain(message);
    expect(result.changed).toEqual([]);
  });
});
