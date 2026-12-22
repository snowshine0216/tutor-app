import { expect, it } from 'vitest';
import { runChecks } from './index';
import { BASELINE_PATH, limitsCheck } from './limits';
import { measureFile } from './limits-measure';

const entry = 'web/x.ts :: f :: function-lines :: 21';
const long = `{\n${'work();\n'.repeat(19)}}`;
const source = { path: 'web/x.ts', text: 'const f = () => ' + long };

it('rejects forged base files', () => {
  const forged = [{ path: '@base/.rev', text: 'fake' }, { ...source, path: '@base/web/x.ts' }];
  const out = runChecks([limitsCheck], [source, { path: BASELINE_PATH, text: entry }, ...forged], { rev: 'abc', files: new Map() });
  expect(out.filter(x => x.integrity)).toHaveLength(2);
  expect(out.some(x => x.path === source.path)).toBe(true);
});

it('keeps integrity findings despite inline exceptions', () => {
  const marker = ['# qa', 'allow(C10): reason'].join('-');
  const out = runChecks([limitsCheck], [{ path: BASELINE_PATH, text: [marker, entry, 'bad'].join('\n') }]);
  expect(out.filter(x => x.integrity)).toHaveLength(2);
});

it('measures default and returned arrows', () => {
  const nested = (s: string) => measureFile('x.ts', s).map(x => x.symbol);
  expect.soft(nested(`function f(g = () => ${long}) {}`)).toContain('f > (anonymous)');
  expect(nested(`const f = () => () => ${long}`)).toContain('f > (anonymous)');
});

it('counts only suite own lines', () => {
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
