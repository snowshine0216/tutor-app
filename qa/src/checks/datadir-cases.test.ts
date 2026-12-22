// C3 and guard case names: the names in a test meta's `cases` are data; every other text is still scanned.
import { describe, expect, it } from 'vitest';
import { testDataDirCheck } from './datadir';

// Joined so that no line of this file uses the path itself.
const CALL = `rmSync('/repo/backend/${'data'}')`;
const NAME = JSON.stringify(`denies ${CALL}`);
const cases = `{ meta: { guards: ['R1.1'], cases: [${NAME}] } }`;
const found = (...lines: string[]) =>
  testDataDirCheck.run([{ path: 'qa/src/a.test.ts', text: lines.join('\n') }]).map((x) => x.line);

describe('C3 ignores only the case names of a test meta', () => {
  it('ignores a case name, on one line or several', () => {
    expect(found(`it.each(rows)('t %s', ${cases}, f);`)).toEqual([]);
    expect(found("it.each(rows)('t %s', { meta: { guards: ['R1.1'], cases: [", `  ${NAME},`, '] } }, f);')).toEqual([]);
  });

  it('still fails a real call on the same line as such a list, or after it', () => {
    expect(found(`it.each(rows)('t %s', ${cases}, () => ${CALL});`)).toEqual([1]);
    expect(found("it('t', { meta: { guards: ['R1.1'], cases: [", `  ${NAME},`, `] } }, () => ${CALL});`)).toEqual([3]);
  });

  it.each([
    ['a plain array', `const x = { cases: [${NAME}] };`],
    ['meta of something that is not a test', `make('t', { meta: { cases: [${NAME}] } });`],
    ['the meta of a suite', `describe('t', { meta: { cases: [${NAME}] } }, f);`],
    ['a cases property outside meta', `it('t', { cases: [${NAME}] }, f);`],
  ])('still scans %s', (_, line) => {
    expect(found('', line)).toEqual([2]);
  });

  it('scans a file it cannot parse as plain text', () => {
    expect(found(`it.each(rows)('t %s', ${cases}, f);`, 'const =')).toEqual([1]);
  });
});
