import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { focusCheck } from '../checks/focus';
import { classify } from './level';
import { parsePolicy } from './policy';
import { reach } from './reach';

const policy = parsePolicy(readFileSync(new URL('../../blast-policy.json', import.meta.url), 'utf8'));
const page = { pages: ['/read'], journeys: ['J11'] };
const levelOf = (path: string, before: string | undefined, after: string) => classify([{ path, lines: 3, before, after }], policy, page).level;
const head = "import { it, describe } from 'vitest';\n";
const plain = "it('a', () => {});\nit('b', () => {});\n";
const FORMS = [
  "it['only']('b', () => {});", "it[`skip`]('b', () => {});", "(it as any).only('b', () => {});", "describe['skip']('b', () => {});",
  "const { only } = it;\nonly('b', () => {});", "const { skip: later } = it;\nlater('b', () => {});", "const t = it;\nt.only('b', () => {});",
  "const t = it;\nconst u = t;\nu['todo']('b');", "it[mode]('b', () => {});", "it['each']([1])['only']('b', () => {});",
];

it('sees a focused or skipped test in any spelling, in a new and in an existing file', { meta: { guards: ['R362.42'] } }, () => {
  const path = 'web/src/example.test.ts';
  expect(FORMS.filter(form => levelOf(path, undefined, head + plain + form) !== 'Large')).toEqual([]);
  expect(FORMS.filter(form => levelOf(path, head + plain, head + plain + form) !== 'Large')).toEqual([]);
  expect(levelOf(path, undefined, "import { it as check } from 'vitest';\ncheck.only('b', () => {});")).toBe('Large');
  expect(levelOf(path, undefined, "import { test as base } from '@playwright/test';\nconst test2 = base.extend({});\ntest2.skip('b', () => {});")).toBe('Large');
  expect(levelOf(path, undefined, head + plain + "it.each([1])('c', () => {});\nconst rows = { only: 1 };\nrows.only;\nrows['skip'];")).toBe('Small');
});

it('reports the same spellings in the static check C7, one finding for each line', { meta: { guards: ['R362.43'] } }, () => {
  const linesOf = (text: string) => focusCheck.run([{ path: 'web/src/example.test.ts', text }]).map(f => f.line);
  expect(FORMS.filter(form => !linesOf(head + form).length)).toEqual([]);
  expect(linesOf(head + 'it' + ".only('b', () => {});")).toEqual([2]);
  expect(linesOf(head + plain)).toEqual([]);
});

it('reads a comment sign inside a CSS string as text, so a hidden global rule is not scoped', { meta: { guards: ['R362.44'] } }, () => {
  const path = 'web/src/read/local.module.css';
  const hidden = '.a{content:"/*"} body{display:none} .b{content:"*/"}';
  expect(levelOf(path, '.a{color:red}', hidden)).toBe('Medium');
  expect(levelOf(path, '.a{color:red}', ".a{content:'/*'} body{display:none} .b{content:'*/'}")).toBe('Medium');
  expect(levelOf(path, '.a{color:red}', '/* body{} "*/ .a{content:"x"}')).toBe('Small');
});

it('does not guess the reach of a style module that takes in another file', { meta: { guards: ['R362.45'] } }, () => {
  const files = (css: string) => ({
    'web/src/App.tsx': "import { Read } from './pages/Read'; const PAGES = { '/read': Read };",
    'web/src/main.tsx': "import './App';", 'web/src/pages/Read.tsx': "import s from './a.module.css';\nexport const Read = () => s;",
    'web/src/pages/a.module.css': css, 'web/src/pages/b.module.css': '.b{}',
  });
  const result = (css: string) => reach(files(css), ['web/src/pages/a.module.css'], [{ id: 'J11', routes: ['/read'] }]);
  expect(result('.a{}')).toEqual({ pages: ['/read'], journeys: ['J11'] });
  for (const css of ["@import './b.module.css';", '@import url(b.module.css);', "@value x from './b.module.css';"]) {
    expect(result(css)).toEqual({ error: 'web/src/pages/a.module.css: unresolved import' });
  }
});

it('rejects a computed member on a test callback parameter in C7 and blast', { meta: { guards: ['R362.57'] } }, () => {
  const path = 'web/src/computed.test.ts';
  const forms = [
    "it('test', t => { const mode = 'skip'; t[mode](); });",
    "it('test', t => t['sk' + 'ip']());",
    "it('test', t => { const a = (t as any); const b = a; const fn = b[mode]; });",
    "it('test', t => { let a; a = t; const { [mode]: fn } = a; fn(); });",
    "it('test', ({ [mode]: fn }) => fn());",
    "function body(t: any) { const fn = t?.[mode]; fn?.(); } it('test', body);",
    "const body = (t: any) => t[mode]; const alias = body; it.each([1])('test', alias);",
  ];
  for (const form of forms) {
    const text = head + form;
    expect.soft(focusCheck.run([{ path, text }]), form).toMatchObject([{ check: 'C7', path }]);
    expect.soft(levelOf(path, undefined, text), form).toBe('Large');
  }
});

it('allows ordinary helper indexing and plain literal keys in test callbacks', { meta: { guards: ['R362.67'] } }, () => {
  const path = 'web/src/computed.test.ts';
  const text = head + "function visit(rows, i) { rows[i](); } it('test', t => { visit(rows, 0); return t['expect']; });";
  expect(focusCheck.run([{ path, text }])).toEqual([]);
  expect(levelOf(path, undefined, text)).toBe('Small');
});
