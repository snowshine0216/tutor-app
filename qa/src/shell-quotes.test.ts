// The short form of shell-linear.growth.test.ts, small enough to run for every mutant (docs/qa/verification.md).
import { describe, expect, it } from 'vitest';
import { writesCode } from './bash-data';
import { all, differ, oldBlank } from './shell-linear-fixture';
import { blankQuoted } from './shell-quotes';

describe('T109 G2: quoted text and code that writes', () => {
  it('empties quoted text and keeps a redirect target', () => {
    expect(differ(all(["'", '"', '\\', '$', '>', '|', ' ', 'a', '\n'], 3), oldBlank, blankQuoted)).toEqual([]);
    expect(differ(all(['"', '\\"', "'", '> ', '>| ', '`', 'b '], 3), oldBlank, blankQuoted)).toEqual([]);
    for (const text of ["a 'x' b 'y' c", 'echo "x" > "y" "z"']) expect(blankQuoted(text), text).toBe(oldBlank(text));
  });

  it('open() writes only with a write mode after it, in the same call', () => {
    for (const code of ["open(p, 'w')", "x = open(p,'a+')"]) expect.soft(writesCode(code), code).toBe(true);
    for (const code of ["open(p, 'r')", "join(a, 'w')", "x = [1, 'w', open(p)]", "f(a, 'w') + open(p)", "open(p); g(b, 'x')"])
      expect.soft(writesCode(code), code).toBe(false);
  });
});
