import { describe, expect, it } from 'vitest';
import { CHECK_FILE, FILE, JOURNEY, guardsOf, messages, meta, read, testSource } from './fixture';

describe('EXTRACT: the recognized forms', () => {
  it('reads a test inside describe with its key, place and normalized assertions', () => {
    const text = `describe('outer', () => {\n  it('adds', ${meta("'R1.1', 'R2.3'")}, () => {\n    const x = 1; // note\n    expect(x).toBe( 1 );\n  });\n});`;
    const base = { kind: 'test', file: FILE, line: 2, describe: ['outer'], title: 'adds', assertions: ['expect ( x ) . toBe ( 1 )'], body: expect.any(String) };
    expect(read(text)).toEqual({ problems: [], guards: [{ ...base, key: 'R1.1', correction: 'R1' }, { ...base, key: 'R2.3', correction: 'R2' }] });
  });

  it('reads it.each, describe.each and loops with cases', () => {
    const each = `describe.each([1])('n %s', () => {\n it.each([2])('t %s', ${meta("'R1.1'", ", cases: ['n 1 t 2']")}, (v) => expect(v).toBe(2));\n});`;
    const loop = `for (const v of [1]) { test(\`v\${v}\`, ${meta("'R1.2'", ", cases: ['v1']")}, async () => { await expect(p(v)).resolves.toBe(1); }); }`;
    const got = read(`${each}\n${loop}`);
    expect(got.problems).toEqual([]);
    expect(got.guards.map((g) => [g.key, g.describe, g.title, g.cases])).toEqual([
      ['R1.1', ['n %s'], 't %s', ['n 1 t 2']], ['R1.2', [], '`v${v}`', ['v1']],
    ]);
  });

  it('reads guards on a check object', () => {
    const text = `export const c = { id: 'C10', title: 'limits', guards: ['R1.1'], run: (files) => find(files) };`;
    expect(read(text, CHECK_FILE)).toEqual({ problems: [], guards: [{ key: 'R1.1', correction: 'R1', kind: 'check', file: CHECK_FILE, line: 1, describe: [], title: 'C10', assertions: [], body: expect.any(String) }] });
  });

  it('reads a journey annotation, alone or in an array', () => {
    const one = `test('J1 opens', { annotation: { type: 'guard', description: 'R71.8' } }, async () => { await expect(a).toBeVisible(); });`;
    const many = `test('J2', { annotation: [{ type: 'issue', description: 'x' }, { type: 'guard', description: 'R71.9' }] }, async () => { await expect(a).toBeVisible(); });`;
    const got = read(`${one}\n${many}`, JOURNEY);
    expect(got.problems).toEqual([]);
    expect(got.guards.map((g) => [g.key, g.kind, g.title])).toEqual([['R71.8', 'journey', 'J1 opens'], ['R71.9', 'journey', 'J2']]);
  });

  it('a comment or a string is never a guard', () => {
    const text = `// it('x', ${meta("'R1.1'")}, fn)\n/* guards: ['R1.2'] */\nconst s = "it('x', { meta: { guards: ['R1.3'] } })";\nit('plain', () => { expect(1).toBe(1); });`;
    expect(read(text)).toEqual({ guards: [], problems: [] });
  });
});

describe('EXTRACT: what counts as an assertion', () => {
  const helpers = "import { strictEqual } from 'node:assert';\nconst check = (a) => expect(a).toBe(1);\nfunction deep(a) { check(a); }\nconst noop = (a) => a;\n";
  it.each([
    'expect.soft(a).toBe(1);', 'assert.equal(a, 1);', 'assert(a);', 'strictEqual(a, 1);', 'expectTypeOf(a).toEqualTypeOf<number>();',
    'for (const v of a) expect(v).toBe(1);', 'await vi.waitFor(() => expect(a).toBe(1));', 'check(a);', 'deep(a);',
    'expect(a).not.toThrow();',
  ])('accepts %s', (body) => {
    const text = helpers + testSource('t', "'R1.1'", body);
    expect(messages(text)).toEqual([]);
    expect(guardsOf(text)[0].assertions).toHaveLength(1);
  });

  it.each(['', 'run(a);', 'expect(a);', 'expect.assertions(1);', 'log(expect);', 'noop(a);'])('rejects a body of "%s"', (body) => {
    expect(messages(helpers + testSource('t', "'R1.1'", body))).toEqual([`R1.1 ${FILE}:5 the callback has no assertion`]);
  });
});
