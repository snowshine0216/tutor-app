import { describe, expect, it } from 'vitest';
import { isSpecFile, measureFile } from './limits-measure';
import { BASELINE_PATH, formatEntry, inScope, limitsCheck } from './limits';
import { BASE_PREFIX, BASE_REV } from './limits-provenance';

const body = (n: number) => Array.from({ length: n }, (_, i) => `  const v${i} = ${i};`);
const measured = (path: string, ...lines: string[]) => measureFile(path, lines.join('\n')).map(formatEntry);
const longBody = (open: string, close: string) => [open, ...body(19), close];
const sym = (path: string, ...lines: string[]) => measureFile(path, lines.join('\n')).map((m) => m.symbol);

describe('C10 symbols: a violation is named after the code that holds it, so the baseline survives line shifts', () => {
  it('names functions by declaration, variable, object property, class property and key text', () => {
    expect(sym('web/src/a.ts', ...longBody('function decl() {', '}'))).toEqual(['decl']);
    expect(sym('web/src/a.ts', ...longBody('const v = function () {', '};'))).toEqual(['v']);
    expect(sym('web/src/a.ts', ...longBody('const o = { prop: () => {', '} };'))).toEqual(['prop']);
    expect(sym('web/src/a.ts', ...longBody("const o = { 'a-b': () => {", '} };'))).toEqual(["'a-b'"]);
    expect(sym('web/src/a.ts', 'class K {', ...longBody('  field = () => {', '  };'), '}')).toEqual(['field']);
    expect(sym('web/src/a.ts', 'class K {', ...longBody('  #hidden() {', '  }'), '}')).toEqual(['#hidden']);
    expect(sym('web/src/a.ts', 'const o = {', ...longBody('  method() {', '  }'), '};')).toEqual(['method']);
    expect(sym('web/src/a.ts', ...longBody('export default () => {', '};'))).toEqual(['(anonymous)']);
    expect(sym('web/src/a.ts', 'class K {', ...longBody('  #p = () => {', '  };'), '}')).toEqual(['#p']);
    expect(sym('web/src/a.ts', ...longBody('const { a } = () => {', '};'))).toEqual(['(anonymous)']);
  });
  it('names callbacks by callee, joins nested ones with >, and truncates a long callee', () => {
    expect(sym('web/src/a.ts', ...longBody('app.get(() => {', '});'))).toEqual(['app.get#cb']);
    expect(sym('web/src/a.ts', ...longBody('a?.b(() => {', '});'))).toEqual(['a?.b#cb']);
    expect(sym('web/src/a.ts', ...longBody('new Promise((ok) => {', '});'))).toEqual(['Promise#cb']);
    expect(sym('web/src/a.ts', ...longBody('foo("title", () => {', '});'))).toEqual(['foo#cb']); // only test titles are part of the name
    const long = 'someVeryLongObjectName.anotherVeryLongPropertyName.finalMethodName';
    expect(sym('web/src/a.ts', ...longBody(`${long}(() => {`, '});'))).toEqual([`${long.slice(0, 40)}#cb`]);
    expect(sym('web/src/a.tsx', 'const C = () => <b onClick={() => {', ...body(19), '}} />;')).toContain('C > (jsx callback)');
  });
  it('collapses whitespace in a callee and keeps the baseline separator out of a title', () => {
    expect(sym('web/src/a.ts', ...longBody('foo\n   .bar(() => {', '});'))).toEqual(['foo .bar#cb']);
    expect(sym('web/src/a.ts', ...longBody('it("x :: y", () => {', '});'))).toEqual(['it("x : y")#cb']);
  });
  it('numbers duplicates in source order', () => {
    const out = sym('web/src/a.ts', ...longBody('a.b(() => {', '});'), ...longBody('a.b(() => {', '});'), ...longBody('a.b(() => {', '});'));
    expect(out).toEqual(['a.b#cb', 'a.b#cb #2', 'a.b#cb #3']);
  });
});

describe('C10 function kinds: every function-like with a long body is measured', () => {
  it.each([
    ['function expression', 'const f = function () {', '};'],
    ['object method', 'const o = { m() {', '} };'],
    ['class method', 'class K { m() {', '} }'],
    ['class private method', 'class K { #m() {', '} }'],
    ['arrow', 'const f = () => {', '};'],
    ['declaration', 'function f() {', '}'],
  ])('%s', (_kind, open, close) => expect(measured('web/src/a.ts', ...longBody(open, close))).toHaveLength(1));
  it('does not measure a bodiless declaration or an interface', () => {
    expect(measured('web/src/a.ts', 'declare function f(a: number): void;', 'interface I { m(): void }')).toEqual([]);
  });
});

describe('C10 block statements: each kind is a level, and so is an if inside an if without braces', () => {
  const inFourth = (open: string, close: string) => ['function g(a: any) {', '  if (a) {', '    for (const x of a) {', '      try {', open, '        y();', close, '      } catch {}', '    }', '  }', '}'];
  it.each([
    ['for', 'for (;;) {', '}'], ['for-in', 'for (const k in a) {', '}'], ['for-of', 'for (const k of a) {', '}'],
    ['while', 'while (a) {', '}'], ['do', 'do {', '} while (a);'], ['switch', 'switch (a) { default:', '}'], ['try', 'try {', '} catch {}'],
  ])('%s is the fourth level', (_name, open, close) => {
    expect(measured('web/src/a.ts', ...inFourth(open, close))).toEqual(['web/src/a.ts :: g :: nesting :: 4']);
  });
  it('counts an if nested in the consequent of another if, but not an else-if', () => {
    expect(measured('web/src/a.ts', 'function g(a: any) {', '  if (a) if (a) if (a) if (a) x();', '}')).toEqual(['web/src/a.ts :: g :: nesting :: 4']);
    expect(measured('web/src/a.ts', 'function g(a: any) {', '  if (a) x(); else if (a) x(); else if (a) x(); else if (a) x();', '}')).toEqual([]);
  });
  it('counts a function expression passed to a call as a level', () => {
    expect(measured('web/src/a.ts', 'function g(a: any) {', '  a.map(function () {', '    if (a) {', '      for (;;) {', '        if (a) { x(); }', '      }', '    }', '  });', '}')).toEqual(['web/src/a.ts :: g :: nesting :: 4']);
  });
  it('measures the top level of a module as its own unit', () => {
    expect(measured('web/src/a.ts', 'if (a) { if (a) { if (a) { if (a) { x(); } } } }')).toEqual(['web/src/a.ts :: (module) :: nesting :: 4']);
  });
});

describe('C10 test callbacks: only describe/suite containers are exempt from the function limit (N15)', () => {
  it.each(['describe', 'suite', 'test.describe', 'describe.each([1])', 'test.describe.serial', ['describe', 'on' + 'ly'].join('.')])('%s body is a container: not measured', (head) => {
    expect(measured('web/src/a.test.ts', `${head}('t', () => {`, ...body(25), '});')).toEqual([]);
  });
  it.each(['it', 'test', 'beforeEach', 'afterEach', 'beforeAll', 'afterAll', ['it', 'on' + 'ly'].join('.'), ['test', 'sk' + 'ip'].join('.'), 'it.each([1])'])('%s callback is a function: a 27-line body is flagged', (head) => {
    expect(measured('web/src/a.test.ts', `${head}('t', () => {`, ...body(25), '});')).toHaveLength(1);
    expect(measured('web/src/a.test.ts', `${head}('t', () => {`, ...body(17), '});')).toEqual([]);
  });
  it('still counts nesting inside a container and inside an it, each as its own unit', () => {
    const deep = ['  if (a) {', '    for (const x of a) {', '      try {', '        switch (x) { default: x(); }', '      } finally {}', '    }', '  }'];
    expect(measured('web/src/a.test.ts', 'describe("d", () => {', 'it("t", () => {', ...deep, '});', '});')).toEqual(['web/src/a.test.ts :: describe("d")#cb > it("t")#cb :: nesting :: 4']);
    expect(measured('web/src/a.test.ts', 'describe("d", () => {', ...deep, '});')).toEqual(['web/src/a.test.ts :: describe("d")#cb :: nesting :: 4']);
  });
  it('counts a test.step callback as a level of its test, not as a unit of its own', () => {
    const deep = ['  if (a) {', '    for (const x of a) {', '      try { x(); } finally {}', '    }', '  }'];
    const out = measured('qa/e2e/journeys/j1.spec.ts', 'test("t", async () => {', '  await test.step("s", async () => {', ...deep, '  });', '});');
    expect(out).toContain('qa/e2e/journeys/j1.spec.ts :: test("t")#cb :: nesting :: 4');
  });
  it('flags a callback of another call, a test.step and a call not rooted in a test function', () => {
    expect(measured('web/src/a.test.ts', 'other(() => {', ...body(25), '});')).toHaveLength(1);
    expect(measured('web/src/a.test.ts', 'test.step("s", () => {', ...body(25), '});')).toHaveLength(1);
    expect(measured('web/src/a.test.ts', 'foo.it(() => {', ...body(25), '});')).toHaveLength(1);
  });
  it('knows which paths are specs', () => {
    expect(['a.test.ts', 'web/a.spec.tsx', 'qa/e2e/journeys/mic.ts'].every(isSpecFile)).toBe(true);
    expect(['web/src/a.ts', 'a.test.tsx.bak', 'a.testing.ts', 'xqa/e2e/journeys/mic.ts', 'qa/e2e/other.ts'].some(isSpecFile)).toBe(false);
  });
});

describe('C10 baseline parsing and scope', () => {
  const file = { path: 'web/src/a.ts', text: ['const f = () => {', ...body(25), '};'].join('\n') };
  const atBase = [{ path: BASE_REV, text: 'abc' }, { path: `${BASE_PREFIX}${file.path}`, text: file.text }];
  const run = (base: string) => limitsCheck.run([file, { path: BASELINE_PATH, text: base }, ...atBase]).map((x) => x.message.slice(0, 20));
  it('treats a three-part line and a non-numeric value as malformed, and ignores comments and blank lines', () => {
    expect(run('web/src/a.ts :: f :: 27\nweb/src/a.ts :: f :: function-lines :: many')).toEqual(['malformed baseline e', 'malformed baseline e', 'f: function-lines 27']);
    expect(run('# note\n\n   \nweb/src/a.ts :: f :: function-lines :: 27')).toEqual([]);
  });
  it('reports a malformed line against the baseline file with the check id', () => {
    const x = limitsCheck.run([{ path: BASELINE_PATH, text: 'junk' }])[0];
    expect(x).toMatchObject({ check: 'C10', path: BASELINE_PATH, line: 1 });
    expect(BASELINE_PATH).toBe('qa/code-limits.txt');
    expect(limitsCheck.title).toContain('200 lines');
  });
  it('anchors the scope and the exclusions', () => {
    expect(['x/web/src/a.ts', 'web/src/a.tsx.bak', 'web/src/a.ts5', 'web/a'].some(inScope)).toBe(false);
    expect(['web/distant/a.ts', 'web/src/mydist/a.ts', 'web/src/generatedish/a.ts', 'web/src/a.d.tsx'].every(inScope)).toBe(true);
    const excluded = ['web/dist/a.ts', 'web/src/dist/a.ts', 'web/src/a.d.ts', 'web/src/a.gen.ts', 'web/src/a.gen.tsx', 'qa/.stryker-tmp/a.ts', 'shared/node_modules/x/a.ts', 'backend/src/generated/a.ts'];
    expect(excluded.some(inScope)).toBe(false);
  });
});
