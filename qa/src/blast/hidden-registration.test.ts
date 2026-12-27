import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { focusCheck } from '../checks/focus';
import { READING_MUTANTS } from '../mutants/reading-cases';
import { classify } from './level';
import { parsePolicy } from './policy';

const policy = parsePolicy(readFileSync(new URL('../../blast-policy.json', import.meta.url), 'utf8'));
const page = { pages: ['/read'], journeys: ['J11'] };
const levelOf = (path: string, before: string | undefined, after: string) => classify([{ path, lines: 3, before, after }], policy, page).level;
const path = 'web/src/example.test.ts';
const head = "import { it } from 'vitest';\n";
const plain = "it('a', () => {});\n";
const linesOf = (text: string, at = path) => focusCheck.run([{ path: at, text }]).map(f => f.line);

const HIDDEN = [
  "import { it as check } from 'vitest';\ncheck('b', { only: true }, () => {});",
  "import { it } from 'vitest';\nconst t = it;\nt('b', { only: true }, () => {});",
  "import * as v from 'vitest';\nv.it['only']('b', () => {});",
  "import * as v from 'vitest';\nv.it('b', { only: true }, () => {});",
  "const v = await import('vitest');\nv.it('b', { skip: true }, () => {});",
  "globalThis.it('b', { todo: true }, () => {});",
  "import { it } from 'vitest';\nit('b', (t) => { t.skip(); });",
  "import { it } from 'vitest';\nit('b', ({ skip }) => { skip(); });",
  "import { it } from 'vitest';\nit('b', ({ skip: stop }) => { stop('later'); });",
  "import { it } from 'vitest';\nconst body = (t: any) => { t['skip'](); };\nit('b', body);",
  "import { it } from 'vitest';\nit('b', (t) => { const { skip } = t; skip(); });",
  "import { it } from 'vitest';\nit('b', (t) => { const stop = t.skip; stop(); });",
  "import { it } from 'vitest';\nit('b', (t) => t.skip?.());",
  "import { test } from '@playwright/test';\ntest('b', async ({ page }, info) => { info.fixme(); });",
  "import { it } from 'vitest';\nlet run;\nrun = it;\nrun('b', { only: 1 }, () => {});",
  "import { it } from 'vitest';\nconst [run] = [it];\nrun('b', { fails: true }, () => {});",
  "import { it } from 'vitest';\nit('b', (t) => { t.skip.call(t); });",
  "import * as v from 'vitest';\nv.it['only'].each([1])('b', () => {});",
];

const RENAMED = [
  "import { it as check } from 'vitest';\ncheck('b', options, () => {});",
  "import { expect as want, it } from 'vitest';\nit('b', () => {});",
  "import * as v from 'vitest';\nv.it('b', () => {});",
  "import { it as check } from './test-help';\ncheck('b', () => {});",
  "const v = await import('vitest');\nv.it('b', () => {});",
  "const { it: check } = require('vitest');\ncheck('b', () => {});",
  "import { it } from 'vitest';\nconst run = it;\nrun('b', () => {});",
  "import { it } from 'vitest';\nregister(it);",
  "import { it } from 'vitest';\nconst held = { it };\nheld.it('b', () => {});",
];

it('finds a skipped or focused test by its shape, whatever the test function is called', { meta: { guards: ['R362.48'] } }, () => {
  expect(HIDDEN.filter(text => !linesOf(text).length)).toEqual([]);
  expect(HIDDEN.filter(text => levelOf(path, undefined, text) !== 'Large')).toEqual([]);
  expect(HIDDEN.filter(text => levelOf(path, head + plain, text + '\n' + plain) !== 'Large')).toEqual([]);
});

it('cannot prove the level of a test file that gives a test function another name', { meta: { guards: ['R362.56'] } }, () => {
  expect(RENAMED.filter(text => levelOf(path, undefined, text) !== 'Large')).toEqual([]);
  expect(RENAMED.filter(text => levelOf(path, text, text + '\n// more') !== 'Large')).toEqual([]);
  const usual = [plain, "describe.each([1])('n', () => { it('b', () => {}); });", "const ids = rows.map((it) => it.id);", "/x/.test('x');", "const row = { test: 1 };"];
  expect(usual.filter(text => levelOf(path, undefined, head + text) !== 'Small')).toEqual([]);
});

it('leaves ordinary data and options with these words alone', () => {
  const plainUses = ["const rows = { only: 1, skip: 2 };\nrows.only;\nrows['skip'];", "expect.fail('no');", "const { fail } = { fail: 1 };\nfail;",
    "build({ skip: true });", "it('b', { only: false, timeout: 9 }, () => {});", "startRelay('x', { fail: 'boom' });", "it.each([1])('c', (n) => n);"];
  expect(plainUses.filter(text => linesOf(head + plain + text).length)).toEqual([]);
  expect(plainUses.filter(text => levelOf(path, undefined, head + plain + text) !== 'Small')).toEqual([]);
});

it('checks a helper file that registers tests as well', { meta: { guards: ['R362.49'] } }, () => {
  expect(linesOf("import { it } from 'vitest';\nexport const check = it" + '.only;', 'web/src/test-help.ts')).toEqual([2]);
  expect(linesOf("export const list = rows.skip(2);", 'web/src/list.ts')).toEqual([]);
});

it('a rule with its own seeded faults is never a Small change', { meta: { guards: ['R362.50'] } }, () => {
  const rules = READING_MUTANTS.map(([source]) => `${source}.ts`);
  expect(rules.length).toBeGreaterThan(4);
  expect(rules.filter(rule => levelOf(rule, 'export const a = 1;', 'export const a = 2;') === 'Small')).toEqual([]);
  expect(levelOf('web/src/pages/Read.tsx', 'export const a = 1;', 'export const a = 2;')).toBe('Small');
});
