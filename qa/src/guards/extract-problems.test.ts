// Criterion EXTRACT: every malformed declaration is reported by key and file; the control beside it is clean.
import { describe, expect, it } from 'vitest';
import { CHECK_FILE, FILE, JOURNEY, messages, meta, read, testSource } from './fixture';

const body = '() => { expect(1).toBe(1); }';
const withOptions = (options: string, title = "'t'") => `it(${title}, ${options}, ${body});`;
const CONTROL = testSource('t', "'R1.1'");
const stray = 'guard metadata on something that is not a recognized test or check';

describe('EXTRACT: malformed test declarations', () => {
  it.each([
    ['duplicate key', `${CONTROL}\n${testSource('u', "'R1.1'")}`, `R1.1 ${FILE}:2 duplicate key, also declared at ${FILE}:1`],
    ['key twice on one test', withOptions(meta("'R1.1', 'R1.1'")), `R1.1 ${FILE}:1 duplicate key, also declared at ${FILE}:1`],
    ['malformed key', withOptions(meta("'R1'")), `R1 ${FILE}:1 malformed key, use R<n>.<k>`],
    ['non-literal element', withOptions(meta('KEY')), `- ${FILE}:1 guards of "t" must be a literal array of strings`],
    ['non-literal list', withOptions('{ meta: { guards: KEYS } }'), `- ${FILE}:1 guards of "t" must be a literal array of strings`],
    ['non-literal meta', `// guards\n${withOptions('{ meta: shared }')}`, `- ${FILE}:2 meta of "t" must be a literal object without spreads`],
    ['spread meta', withOptions('{ meta: { ...shared, guards: ["R1.1"] } }'), `R1.1 ${FILE}:1 meta of "t" must be a literal object without spreads`],
    ['empty guards', withOptions(meta('')), `- ${FILE}:1 guards of "t" is empty`],
    ['non-literal cases', withOptions(meta("'R1.1'", ', cases: CASES')), `R1.1 ${FILE}:1 cases must be a literal array of strings`],
    ['empty cases', withOptions(meta("'R1.1'", ', cases: []')), `R1.1 ${FILE}:1 cases is empty`],
    ['repeated case', withOptions(meta("'R1.1'", ", cases: ['a', 'a']")), `R1.1 ${FILE}:1 repeated case "a"`],
    ['cases without guards', withOptions("{ meta: { cases: ['a'] } }", "'t' /* guards */"), `- ${FILE}:1 cases of "t" without guards`],
    ['missing callback', `it('t', ${meta("'R1.1'")});`, `R1.1 ${FILE}:1 missing callback`],
    ['template title', withOptions(meta("'R1.1'"), '`a ${b}`'), `R1.1 ${FILE}:1 dynamic title without cases`],
    ['each without cases', `it.each([1])('t', ${meta("'R1.1'")}, ${body});`, `R1.1 ${FILE}:1 dynamic title without cases`],
    ['each describe without cases', `describe.each([1])('d', () => { ${CONTROL} });`, `R1.1 ${FILE}:1 dynamic title without cases`],
  ])('%s', (_name, text, expected) => {
    expect(messages(text)).toContain(expected);
    expect(messages(CONTROL)).toEqual([]);
  });
});

describe('EXTRACT: guard metadata that would otherwise disappear', () => {
  it.each([
    ['suite meta', `describe('d', ${meta("'R1.1'")}, () => {});`, `R1.1 ${FILE}:1 ${stray}`],
    ['options in a variable', `const o = ${meta("'R1.1'")};\nit('t', o, ${body});`, `R1.1 ${FILE}:1 ${stray}`],
    ['bare guards array', "const x = { guards: ['R1.1'] };", `R1.1 ${FILE}:1 ${stray}`],
    ['options after the callback', `it('t', ${body}, ${meta("'R1.1'")});`, `R1.1 ${FILE}:1 ${stray}`],
    ['unknown modifier', `it.extend('t', ${meta("'R1.1'")}, ${body});`, `R1.1 ${FILE}:1 ${stray}`],
    ['annotation in a vitest file', withOptions("{ annotation: { type: 'guard', description: 'R1.1' } }"), `R1.1 ${FILE}:1 annotation guards belong to journeys in qa/e2e/journeys/`],
    ['unparsable file', "it('t', { meta: { guards: [", `- ${FILE}:1 cannot parse a file that mentions guards`],
  ])('%s', (_name, text, expected) => {
    expect(messages(text)).toContain(expected);
    expect(messages(CONTROL)).toEqual([]);
  });

  it.each([
    ['meta in a journey', JOURNEY, withOptions(meta("'R1.1'")), `R1.1 ${JOURNEY}:1 meta guards belong to vitest tests, journeys use annotation`],
    ['non-literal description', JOURNEY, withOptions("{ annotation: { type: 'guard', description: KEY } }"), `- ${JOURNEY}:1 guards of "t" must be a literal array of strings`],
    ['non-literal check guards', CHECK_FILE, "const c = { id: 'C1', guards: KEYS, run };", `- ${CHECK_FILE}:1 guards of "C1" must be a literal array of strings`],
    ['check without run', CHECK_FILE, "const c = { id: 'C1', guards: ['R1.1'] };", `R1.1 ${CHECK_FILE}:1 ${stray}`],
    ['check outside qa/src/checks', 'qa/src/a.ts', "const c = { id: 'C1', guards: ['R1.1'], run };", `R1.1 qa/src/a.ts:1 ${stray}`],
  ])('%s', (_name, path, text, expected) => {
    expect(messages(text, path)).toContain(expected);
    expect(messages("const c = { id: 'C1', guards: ['R1.1'], run: (files) => find(files) };", CHECK_FILE)).toEqual([]);
  });

  it('ignores an unparsable file that never mentions a guard, and files that are not code', () => {
    expect(read('const (')).toEqual({ guards: [], problems: [] });
    expect(read("guards: ['R1.1']", 'docs/a.md')).toEqual({ guards: [], problems: [] });
  });
});
