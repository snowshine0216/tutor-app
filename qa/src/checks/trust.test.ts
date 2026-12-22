import { expect, it } from 'vitest';
import { runChecks } from './index';
import { classifyStaged } from '../guard';
import { BASELINE_PATH, formatEntry, limitsCheck } from './limits';
import { measureFile } from './limits-measure';

const entry = 'web/x.ts :: f :: function-lines :: 21';
const long = `{\n${'work();\n'.repeat(19)}}`;
const source = { path: 'web/x.ts', text: 'const f = () => ' + long };

it('rejects forged base files', { meta: { guards: ['R222.1'] } }, () => {
  const forged = [{ path: '@base/.rev', text: 'fake' }, { ...source, path: '@base/web/x.ts' }];
  const out = runChecks([limitsCheck], [source, { path: BASELINE_PATH, text: entry }, ...forged], { rev: 'abc', files: new Map() });
  expect(out.filter(x => x.integrity)).toHaveLength(2);
  expect(out.some(x => x.path === source.path)).toBe(true);
});

it('keeps integrity findings despite inline exceptions', { meta: { guards: ['R222.2'] } }, () => {
  const marker = ['# qa', 'allow(C10): reason'].join('-');
  const out = runChecks([limitsCheck], [{ path: BASELINE_PATH, text: [marker, entry, 'bad'].join('\n') }]);
  expect(out.filter(x => x.integrity)).toHaveLength(2);
});

it('measures default and returned arrows', { meta: { guards: ['R223.1'] } }, () => {
  const nested = (s: string) => measureFile('x.ts', s).map(x => x.symbol);
  expect.soft(nested(`function f(g = () => ${long}) {}`)).toContain('f > (anonymous)');
  expect(nested(`const f = () => () => ${long}`)).toContain('f > (anonymous)');
});

it('counts only suite own lines', { meta: { guards: ['R223.2'] } }, () => {
  const short = "it('x', () => {\nwork();\nwork();\n});\n";
  const sizes = (n: number) => measureFile('x.test.ts', `describe('d', () => {\n${short.repeat(8)}${'work();\n'.repeat(n)}});`).map(m => m.value);
  expect(sizes(18)).toEqual([]);
  expect(sizes(19)).toEqual([21]);
});

it('counts hooks and excludes overlapping nested test spans once', () => {
  const suite = (inner: string) => measureFile('x.spec.ts', `test.describe('x', () => {\n${'x();\n'.repeat(18)}${inner}\n})`);
  expect(suite('test.beforeEach(() => {})')[0]).toMatchObject({ value: 21, ownLines: true });
  expect(suite('beforeAll(() => {})')[0].value).toBe(21);
  expect(suite('test("x", () => {}); it("y", () => {});')).toEqual([]);
  expect(suite('test("x", () => {}); it("y", () => {});\nx();')[0].value).toBe(21);
});

it('counts nested suites and excludes test callbacks across suite variants', () => {
  const sizes = (name: string, child: string) => measureFile('x.test.ts',
    `${name}('s', () => {\n${'x();\n'.repeat(18)}${child}('t', () => {})\n})`).map(m => m.value);
  expect(sizes('suite', 'it.each([1])')).toEqual([]);
  expect(sizes('describe', 'test')).toEqual([]);
  expect(sizes('test.describe', 'test.describe')).toEqual([21]);
  expect(sizes('describe', 'test.step')).toEqual([21]);
  expect(sizes('describe', 'test.afterAll')).toEqual([21]);
  expect(sizes('describe', 'test.beforeAll')).toEqual([21]);
  expect(sizes('describe', 'test.afterEach')).toEqual([21]);
});

it('subtracts adjacent callbacks of unequal lengths in source order', () => {
  const calls = "it('a', () => {});\ntest('b', () => {\nwork();\n});";
  const suite = `describe('s', () => {\n${'work();\n'.repeat(18)}${calls}\n});`;
  expect(measureFile('x.test.ts', suite)).toEqual([]);
});

it('counts mixed setup lines', { meta: { guards: ['R228.1'] } }, () => {
  const mixed = "setup(); it('y',()=>{});\n";
  const suite = (line: string) => measureFile('x.test.ts', "describe('x',()=>{\n" + line.repeat(25) + '});');
  expect(suite(mixed).length).toBeGreaterThan(0);
  expect(suite(mixed.slice(9))).toEqual([]);
  expect(suite("it('y',()=>{}); setup();\n")[0].value).toBe(27);
});

const growth = (before: string, after: string, path = 'web/x.ts') => {
  const text = measureFile(path, before).map(formatEntry).join('\n');
  const files = [{ path, text: after }, { path: BASELINE_PATH, text }];
  return runChecks([limitsCheck], files, { rev: 'abc', files: new Map([[path, before]]) });
};

it('rejects transferred method allowances', { meta: { guards: ['R229.1'] } }, () => {
  const big = '{\n' + 'work();\n'.repeat(23) + '}';
  const pair = (a: string, b: string) => 'class A { run()' + a + '} class B { run()' + b + '}';
  expect(growth(pair(big, '{}'), pair('{}', big)).length).toBeGreaterThan(0);
  expect(growth(pair(big, '{}'), pair(big, '{}'))).toEqual([]);
});

it('protects check test exceptions', { meta: { guards: ['R230.1'] } }, () => {
  const path = 'qa/src/checks/demo.test.ts';
  const fn = (n: number) => 'function f(){\n' + 'work();\n'.repeat(n - 2) + '}';
  const marker = ['// qa', 'allow(C10): ok'].join('-');
  const check = (text: string) => growth(fn(22), text + '\n' + fn(23), path);
  const staged = (text: string, approved = false) => classifyStaged({
    paths: [path], deleted: [], removed: [], added: [{ path, text }],
  }, approved);
  expect(check('')[0].message).toContain('baseline of 22');
  expect.soft(check(marker).length).toBeGreaterThan(0);
  expect.soft(staged(marker).length).toBeGreaterThan(0);
  expect(staged(marker, true)).toEqual([]);
  expect(staged('} ' + marker)[0].rule).toBe('S4');
  expect(staged('/* ' + marker + ' */')[0].rule).toBe('S4');
  expect(staged(JSON.stringify(marker))).toEqual([]);
  expect(check(JSON.stringify(marker))).toHaveLength(1);
  expect(growth(fn(22), JSON.stringify(marker) + '\n' + fn(23))).toHaveLength(1);
  expect(growth(fn(22), marker + '\n' + fn(23))).toEqual([]);
});

it('assigns ordinals before filtering short methods and includes object owners', () => {
  const objects = 'const a = { run(){} }; const b = { run()' + long + ' };';
  expect(measureFile('x.ts', objects)[0].symbol).toBe('b > run');
  const same = (a: string, b: string) => 'class A { static run()' + a + ' run()' + b + '}';
  expect(measureFile('x.ts', same('{}', long))[0].symbol).toBe('A > run #2');
  expect(growth(same(long, '{}'), same('{}', long))).toHaveLength(1);
});

it('distinguishes registration ranges from surrounding expressions', () => {
  const suite = (line: string) => measureFile('x.test.ts', "describe('x',()=>{\n" + line.repeat(10) + '});');
  expect(suite("setup(); it('y',()=>{\n\nwork();\n});\n")).toEqual([]);
  expect(suite("setup(), it('y',()=>{\nwork();\n});\n")[0].value).toBe(22);
  expect(suite("it(\nsetup(),\n()=>{});\n")[0].value).toBe(22);
});

it('requires a nearby comment with a reason in parsed source', () => {
  const marker = ['qa', 'allow(C7): ok'].join('-');
  const findings = (text: string, line: number, path = 'web/x.ts') => {
    const run = () => [{ path, line, check: 'C7', message: 'focus' }];
    return runChecks([{ id: 'C7', title: 'focus', run }], [{ path, text }]).length;
  };
  expect(findings('export const x: number = 1; // ' + marker, 1)).toBe(0);
  expect(findings('export const x = <b/>; // ' + marker, 1, 'web/x.tsx')).toBe(0);
  expect(findings('/* one\n' + marker + '\n*/', 3)).toBe(0);
  expect(findings('// ' + marker + '\n// ordinary\nx()', 3)).toBe(1);
  expect(findings('x();\n// ' + marker, 1)).toBe(1);
  expect(findings('} // ' + marker, 1)).toBe(1);
  expect(findings('const x = "' + marker + '";', 1, 'web/x.mjs')).toBe(1);
  expect(findings('first\n# ' + marker + '\nthird', 3, 'docs/x.ts.md')).toBe(0);
  expect(findings('# ' + marker + '\nsecond\nthird', 3, 'docs/x.md')).toBe(1);
});

it('recognizes staged TypeScript fixture strings only in check tests', () => {
  const marker = ['// qa', 'allow(C10): ok'].join('-');
  const text = 'export const value: string = ' + JSON.stringify(marker);
  const staged = (path: string) => classifyStaged({ paths: [], deleted: [], removed: [], added: [{ path, text }] }, false);
  expect(staged('qa/src/checks/demo.test.ts')).toEqual([]);
  expect(staged('xqa/src/checks/demo.test.ts')[0].rule).toBe('S4');
  expect(staged('qa/src/checks/demo.test.tsx')[0].rule).toBe('S4');
});

it('preserves class expression owners and registration boundary lines', () => {
  const classes = 'const a = class { run()' + long + ' };';
  expect(measureFile('x.ts', classes)[0].symbol).toBe('a > run');
  const size = (source: string) => measureFile('x.test.ts', "describe('x',()=>{\n" + 'work();\n'.repeat(19) + source + '\n});')[0].value;
  expect(size("it(\n  'title',\n  ()=>{}\n);")).toBe(24);
  expect(size("it('a',()=>{}); it('b',()=>{});")).toBe(21);
});

it('keeps comment approval for other checks and rejects malformed non JSX source', () => {
  const marker = ['// qa', 'allow(C7): ok'].join('-');
  const check = (text: string) => {
    const path = 'qa/src/checks/example.test.ts';
    const run = () => [{ check: 'C7', path, line: 1, message: 'focus' }];
    return runChecks([{ id: 'C7', title: 'focus', run }], [{ path, text }]);
  };
  expect(check(marker)).toEqual([]);
  expect(check('const view = <b/>; ' + marker)).toHaveLength(1);
});
