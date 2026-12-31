// One-time parity of the migration (T109 G3): what the ledger binds and what the code declares are the same set. It is
// deleted with the ledger (G6).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readRepoFiles, repoRoot } from '../checks/repo-files';
import { isCode } from '../checks/types';
import { LEDGER_FILE, parseLedger, type Binding } from './ledger';
import { judgeObligations } from './compare';
import { extract } from './extract';
import { legacyObligations } from './legacy';
import { parity } from './parity';
import type { Guard } from './types';

// The checkout itself, also from a mutation sandbox inside it: Git lists nothing in the sandbox, and instrumented
// sources would declare nothing literal. Parity judges the repository's declarations, not a mutant's.
const root = repoRoot(fileURLToPath(new URL('.', import.meta.url)));
const text = (path: string) => readFileSync(join(root, path), 'utf8');
const ledger = parseLedger(text(LEDGER_FILE));
const bindings = JSON.parse(text('qa/correction-cases.json')) as Binding[];
const retired = JSON.parse(text('qa/src/guards/retired-memberships.json')) as string[];
const retiredSet = new Set(retired);
const retiredMissing = new Set(retired.filter((l) => l.startsWith('missing: ')).map((l) => l.slice('missing: '.length)));
const { guards, problems } = extract(readRepoFiles(root, isCode));
const highest = Math.max(...ledger.map((r) => Number(r.id.slice(1))));
const rawAgainst = (declared: readonly Guard[]) => parity(ledger, bindings, declared);
const against = (declared: readonly Guard[]) => rawAgainst(declared).filter((line) => !retiredSet.has(line));
// A plain test guard that pays a ledger membership: dropping it must be missed (the file order of the checkout does not matter).
const sample = guards.find((g) => g.kind === 'test' && !g.cases && against(guards.filter((x) => x !== g)).length > 0)!;
const swapped = (over: Partial<Guard>) => guards.map((g) => (g === sample ? { ...g, ...over } : g));
const name = [...sample.describe, sample.title].join(' ');
// A correction of the ledger that does not bind the sample.
const other = ledger.find((r) => r.id !== sample.correction && against([...guards, { ...sample, correction: r.id }]).length > 0)!.id;

describe('parity between the ledger and the declared guards', () => {
  it('has the same memberships and check citations in both directions', () => {
    expect(problems).toEqual([]);
    expect(rawAgainst(guards).toSorted()).toEqual(retired);
    expect(against(guards)).toEqual([]);
  });

  it('pays every legacy obligation, and dropping the guards of R64 names R64', () => {
    const base = [LEDGER_FILE, 'qa/correction-cases.json'].map((path) => ({ path, text: text(path) }));
    const owed = legacyObligations(base);
    const active = (list: string[]) => list.filter((p) => !retiredMissing.has(p.replace(/: no guard of .*$/, '')));
    expect(active(judgeObligations(owed, guards, {}).problems)).toEqual([]);
    const dropped = active(judgeObligations(owed, guards.filter((g) => g.correction !== 'R64'), {}).problems);
    expect(dropped.length).toBeGreaterThan(0);
    expect(dropped.filter((p) => !p.startsWith('R64 '))).toEqual([]);
  });

  it('fails on one missing membership', () => {
    expect(against(guards.filter((g) => g !== sample))).toEqual([`missing: ${sample.correction} ${sample.file} :: ${name}`]);
  });

  it('fails on one wrong correction ID', () => {
    expect(against(swapped({ correction: other }))).toEqual([
      `missing: ${sample.correction} ${sample.file} :: ${name}`, `surplus: ${other} ${sample.file} :: ${name}`,
    ]);
  });

  it('fails on one extra guard, on a test and on a check', () => {
    expect(against([...guards, { ...sample, correction: other }])).toEqual([`surplus: ${other} ${sample.file} :: ${name}`]);
    const check = guards.find((g) => g.kind === 'check')!;
    const wrong = ledger.find((r) => !r.enforcers.includes(check.title))!.id;
    expect(against([...guards, { ...check, correction: wrong }])).toEqual([`surplus: ${wrong} ${check.title}`]);
  });

  it('accepts a correction declared only in code, numbered above the highest row of the ledger', () => {
    expect(against([...guards, { ...sample, correction: `R${highest + 1}` }])).toEqual([]);
  });

  it('fails on a number below the highest row that no row uses', () => {
    const without = ledger.filter((r) => r.id !== sample.correction);
    const unused = parity(without, bindings, guards.filter((g) => g === sample || g.correction !== sample.correction))
      .filter((line) => !retiredSet.has(line));
    expect(sample.correction).not.toBe(`R${highest}`);
    expect(unused).toEqual([`surplus: ${sample.correction} ${sample.file} :: ${name}`]);
  });

  it('fails on one wrong file', () => {
    expect(against(swapped({ file: 'qa/src/elsewhere.test.ts' }))).toEqual([
      `missing: ${sample.correction} ${sample.file} :: ${name}`, `surplus: ${sample.correction} qa/src/elsewhere.test.ts :: ${name}`,
    ]);
  });

  it('allows as surplus only a sibling row of a parameterized declaration the ledger binds', () => {
    const rows = { ...sample, title: 'row %s', cases: [name, 'sibling'] };
    expect(against(swapped(rows))).toEqual([]);
    expect(against(swapped({ cases: [name, 'sibling'] }))).toEqual([`surplus: ${sample.correction} ${sample.file} :: sibling`]);
    expect(against([...guards, { ...rows, cases: ['sibling'] }])).toEqual([`surplus: ${sample.correction} ${sample.file} :: sibling`]);
  });

  const added = { ...sample, key: `${sample.correction}.99`, title: 'another layer of the same correction' };
  const addedName = [...added.describe, added.title].join(' ');

  it('accepts an additional key of a correction that is still fully bound', () => {
    expect(against([...guards, added])).toEqual([]);
  });

  it('refuses an additional key once a bound membership of that correction is missing', () => {
    expect(against([...guards.filter((g) => g !== sample), added])).toEqual([
      `missing: ${sample.correction} ${sample.file} :: ${name}`, `surplus: ${sample.correction} ${added.file} :: ${addedName}`,
    ]);
  });

  it('refuses a bound name declared again in another file under an additional key', () => {
    const copy = { ...sample, key: added.key, file: 'qa/src/elsewhere.test.ts' };
    expect(against([...guards, copy])).toEqual([`surplus: ${sample.correction} qa/src/elsewhere.test.ts :: ${name}`]);
  });
});
