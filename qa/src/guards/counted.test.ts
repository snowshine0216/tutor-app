// What counts as an assertion: a real matcher, called, where the callback can reach it.
import { describe, expect, it } from 'vitest';
import { FILE, messages, meta } from './fixture';

const inTest = (body: string, before = '') => `${before}\nit('t', ${meta("'R1.1'")}, async () => { ${body} });`;
const NOT_ASSERTIONS = [
  'expect.getState().toString();', 'expect(1).toString();', 'expect(1).not.toString();', 'expect(1).constructor.is(1);',
  'expect(1).toBe;', 'expect.getState().toEqual(1);', 'expect.extend({}).toBe(1);', 'expect.any(Number).toString();',
  'expect.assertions(0);', 'assert.toString();', 'const never = () => expect(1).toBe(1);',
  'function never() { expect(1).toBe(1); }',
];
const ASSERTIONS = [
  'expect(1).toBe(1);', 'await expect.soft(a).resolves.not.toEqual(1);', 'await expect.poll(f, { timeout: 1 }).toBe(1);',
  'expect(a).to.be.an(\'array\').that.includes(1);', 'expect(a).to.have.length.above(2);', 'expect.fail();', 'expect.unreachable();',
  'expect.assert(a);', 'expectTypeOf(a).parameter(0).toBeString();', 'assert.isTrue(a);', 'assert.strict.equal(a, 1);',
  'const each = () => expect(1).toBe(1); rows.forEach(each);', 'check(); function check() { expect(1).toBe(1); }',
];
const INVERTED = [`it.${'fails'}('t', ${meta("'R1.1'")}, () => { expect(1).toBe(1); });`, `it('t', { fails: true, meta: { guards: ['R1.1'] } }, () => { expect(1).toBe(1); });`];
const only = (message: string) => [`R1.1 ${FILE}:2 ${message}`];

describe('an assertion that can fail the test', () => {
  it('is a matcher that exists, called on an expect call, and not in a function that never runs', { meta: { guards: ['R262.1'] } }, () => {
    NOT_ASSERTIONS.forEach((body) => expect(messages(inTest(body)), body).toEqual(only('the callback has no assertion')));
    ASSERTIONS.forEach((body) => expect(messages(inTest(body)), body).toEqual([]));
    expect(messages(inTest('verify();', 'function verify() { expect(1).toString(); }'))).toEqual(only('the callback has no assertion'));
    INVERTED.forEach((text) => expect(messages(text).join(), text).toContain('an inverted test (fails) proves nothing'));
  });
});

describe('a misplaced list with a readable key', () => {
  it('is reported by that key, however the rest is written', { meta: { guards: ['R262.2'] } }, () => {
    const keys = (options: string) => messages(`it('t', ${options}, () => { expect(1).toBe(1); });`).map((m) => m.split(' ')[0]);
    expect(keys("{ guards: ['R1.1', other] }")).toEqual(['R1.1']);
    expect(keys("{ guards: [...more, 'R1.1', 'R1.2'] }")).toEqual(['R1.1', 'R1.2']);
    expect(keys("{ guards: 'R1.1' }")).toEqual(['R1.1']);
    expect(keys('{ guards: keys }')).toEqual([]);
  });
});

it('counts a helper only in the scope that references it', { meta: { guards: ['R263.1'] } }, () => {
  const other = "it('other', () => { function check() {} check(); });";
  const helper = 'function check() { expect(1).toBe(2); }';
  expect(messages(inTest(helper, other))).toEqual(only('the callback has no assertion'));
  expect(messages(inTest(helper + ' check();', other))).toEqual([]);
});

it('does not count a generator call as an assertion', { meta: { guards: ['R263.5'] } }, () => {
  expect(messages(inTest('function* check() { expect(1).toBe(2); } check();')))
    .toEqual(only('the callback has no assertion'));
});

it('counts value references in property syntax and ignores names used only as keys', { meta: { guards: ['R264.1'] } }, () => {
  const helper = 'function check() { expect(1).toBe(2); } ';
  for (const use of ['void { check: 0 };', 'void row.check;', 'void row?.check;', 'void { check() {} };'])
    expect(messages(inTest(helper + use)), use).toEqual(only('the callback has no assertion'));
  for (const use of ['void { check };', 'void { [check]: 0 };', 'void row[check];', 'check();'])
    expect(messages(inTest(helper + use)), use).toEqual([]);
});

it('ignores a named function expression self-binding when checking reachability', { meta: { guards: ['R270.1'] } }, () => {
  expect(messages(inTest('const check = function verify() { expect(1).toBe(2); };')))
    .toEqual(only('the callback has no assertion'));
  expect(messages(inTest('const check = function verify() { expect(1).toBe(1); }; check();')))
    .toEqual([]);
  expect(messages(inTest('(function verify() { expect(1).toBe(1); })();')))
    .toEqual([]);
});
