// The source reading and the run's reading of the same declarations agree: real vitest runs a temp fixture, and its
// JSON rows prove the guards extracted from the fixture's text.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestRow } from '../evidence';
import { testRows } from '../runfiles';
import { extract } from './extract';
import { prove } from './prove';

const NAME = 'fixture.test.ts';
const FIXTURE = [
  "import { describe, expect, it } from 'vitest';",
  "describe('outer', () => {",
  "  describe('inner', () => {",
  "    it('plain', { meta: { guards: ['R1.1', 'R1.2'] } }, () => { expect(1).toBe(1); });",
  "    it.each([[1], [2]])('row %s', { meta: { guards: ['R2.1'], cases: ['outer inner row 1', 'outer inner row 2'] } }, (n) => { expect(n).toBe(n); });",
  "  });",
  "  describe.each(['x', 'y'])('set %s', (s) => {",
  "    it('same', { meta: { guards: ['R3.1'], cases: ['outer set x same', 'outer set y same'] } }, () => { expect(s).toBe(s); });",
  "  });",
  "  for (const v of ['a', 'b']) it(`loop ${v}`, { meta: { guards: ['R4.1'], cases: ['outer loop a', 'outer loop b'] } }, () => { expect(v).toBe(v); });",
  "});",
  "it.each`n\\n${1}`('tagged $n', { meta: { guards: ['R5.1'], cases: ['tagged 1'] } }, ({ n }) => { expect(n).toBe(1); });",
  // Joined, so C7 does not read this fixture line as a skipped test of this suite.
  `${['it', 'sk' + 'ip'].join('.')}('skipped', { meta: { guards: ['R6.1'] } }, () => { expect(1).toBe(1); });`,
].join('\n');

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'guards-native-')));
let rows: TestRow[] = [];

beforeAll(() => {
  symlinkSync(join(repo, 'node_modules'), join(dir, 'node_modules'), 'junction');
  writeFileSync(join(dir, NAME), FIXTURE);
  const args = [join(repo, 'node_modules/vitest/vitest.mjs'), 'run', '--root', dir, '--reporter=json', '--outputFile=out.json'];
  const run = spawnSync(process.execPath, args, { cwd: dir, encoding: 'utf8' });
  expect(run.status, run.stdout + run.stderr).toBe(0);
  rows = testRows(JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8')), dir);
}, 60_000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const read = () => extract([{ path: NAME, text: FIXTURE }]);
const failed = (results: readonly TestRow[]) =>
  prove(read().guards, results, []).outcomes.filter((o) => o.status === 'failed').map((o) => [o.key, ...o.problems]);

describe('native results prove what the source declares', () => {
  it('extracts every declaration without a problem', () => {
    expect(read().problems).toEqual([]);
    expect(read().guards.map((g) => g.key)).toEqual(['R1.1', 'R1.2', 'R2.1', 'R3.1', 'R4.1', 'R5.1', 'R6.1']);
  });

  it('proves each key, and fails only the skipped one', () => {
    expect(failed(rows)).toEqual([['R6.1', 'skipped case "skipped"']]);
    expect(prove(read().guards, rows, []).problems).toEqual([]);
  });

  it('fails a key by name when one of its rows did not run', () => {
    expect(failed(rows.filter((r) => r.name !== 'outer set y same'))).toContainEqual(['R3.1', 'missing case "outer set y same"']);
  });
});
