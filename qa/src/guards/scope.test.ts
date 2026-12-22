// A name in a test file means what it means where it is written: the nearest declaration around it.
import { describe, expect, it } from 'vitest';
import { FILE, guardsOf, messages, meta } from './fixture';
import { judgeCandidate } from './judge';

const suite = (name: string, key: string, body: string) =>
  `describe('${name}', () => {\n const check = () => {${body}};\n it('${name}', ${meta(`'${key}'`)}, check);\n});`;
const file = (first: string) => `${suite('a', 'R1.1', first)}\n${suite('b', 'R1.2', 'expect(g()).toBe(2);')}`;
const judged = (candidate: string) =>
  judgeCandidate([{ path: FILE, text: file('expect(f()).toBe(1);') }], [{ path: FILE, text: candidate }]);

const guarded = (before: string) => `${before}\nit('t', ${meta("'R1.1'")}, check);`;
const OTHER = 'describe(\'o\', () => { const check = () => { expect(1).toBe(1); }; });';
const UNRESOLVED = [
  OTHER,
  `import { check } from './helpers';\n${OTHER}`,
  `const check = () => { expect(1).toBe(1); };\ndescribe.each([f])('d', (check) => { it('t', ${meta("'R1.1'")}, check); });`,
  'const check = () => { expect(1).toBe(1); };\n{ const { check } = fixtures; it(\'t\', { meta: { guards: [\'R1.1\'] } }, check); }',
];
const ASSERTS = '() => { expect(1).toBe(1); }';
const REASSIGNED = [
  `let check = ${ASSERTS};\ncheck = () => {};`,
  `var check = ${ASSERTS};\nvar check = () => {};`,
  `function check() { expect(1).toBe(1); }\nbeforeAll(() => { check = () => {}; });`,
  `let check = ${ASSERTS};\n[check] = others;`,
];
const inTest = (before: string, body: string) => `${before}\nit('t', ${meta("'R1.1'")}, () => { ${body} });`;
const reassignedHelper = (before: string) => inTest(`${before}\nlet verify = ${ASSERTS};\nverify = () => {};`, 'verify(); expect(2).toBe(2);');
const HELPERS = [reassignedHelper(''), inTest(`let verify = ${ASSERTS};\nverify = noop;\nconst outer = () => { verify(); };`, 'outer(); expect(2).toBe(2);')];
const SHADOWED = [
  inTest("import { equal } from 'node:assert';", 'const { equal } = fakes; equal(1, 1);'),
  inTest("import check from 'node:assert';", 'const check = fakes; check.equal(1, 1);'),
  inTest('const expect = () => ({ toBe() {} });', 'expect(1).toBe(1);'),
];
const helper = (name: string, key: string, body: string) =>
  `describe('${name}', () => { function verify() {${body}} it('t', ${meta(`'${key}'`)}, () => { verify(); }); });`;
const two = `${helper('a', 'R1.1', '')}\n${helper('b', 'R1.2', 'expect(1).toBe(1);')}`;
const assertionsOf = (text: string) => guardsOf(text).map((g) => g.assertions);

describe('names are followed by lexical scope', () => {
  it('keeps each suite its own callback and helpers, and reports a name that is not a function there', { meta: { guards: ['R239.1'] } }, () => {
    expect(judged(file('')).problems).toEqual([expect.stringContaining('R1.1')]);
    expect(judged(file('expect(f()).toBe(1);')).problems).toEqual([]);
    UNRESOLVED.forEach((before) => expect(messages(before.includes('it(') ? before : guarded(before)).join()).toContain('missing callback'));
    expect(assertionsOf(guarded('function check() { expect(2).toBe(2); }'))).toEqual([['expect ( 2 ) . toBe ( 2 )']]);
    expect(assertionsOf(`it('t', ${meta("'R1.1'")}, check);\nfunction check() { expect(3).toBe(3); }`)).toEqual([['expect ( 3 ) . toBe ( 3 )']]);
    expect(assertionsOf(two)).toEqual([[], ['verify ( )']]);
    expect(messages(two)).toEqual([`R1.1 ${FILE}:1 the callback has no assertion`]);
    REASSIGNED.forEach((before) => expect(messages(guarded(before)).join()).toMatch(/^R1\.1 .*missing callback$/));
    HELPERS.forEach((text) => expect(messages(text).join()).toMatch(/^R1\.1 .*calls a helper that is reassigned$/));
    SHADOWED.forEach((text) => expect(messages(text).join()).toMatch(/^R1\.1 .*the callback has no assertion$/));
    expect(messages(inTest('let log = () => {};\nlog = noop;', 'log(); expect(2).toBe(2);'))).toEqual([]);
    expect(messages(inTest("import { equal } from 'node:assert';", 'equal(1, 1);'))).toEqual([]);
  });
});
