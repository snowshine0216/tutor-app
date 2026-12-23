// The describe path of a test in a function is the one of the suite that runs the function, or it is not read at all.
import { describe, expect, it } from 'vitest';
import { FILE, guardsOf, messages, meta, testSource } from './fixture';
import { judgeCandidate } from './judge';

const GROUP = `function group() { ${testSource('x', "'R1.1'")} }`;
const paths = (text: string) => guardsOf(text).map((g) => g.describe);
const judged = (before: string, after: string) => judgeCandidate([{ path: FILE, text: before }], [{ path: FILE, text: after }]).problems;
const UNREAD = [
  GROUP, `${GROUP}\ngroup();`, `${GROUP}\ndescribe('a', group);\ndescribe('b', group);`, `export ${GROUP}\ndescribe('a', group);`,
  `${GROUP}\ndescribe('a', group);\nregister(group);`, `${GROUP}\nexport { group };`, `${GROUP}\ndescribe('a', () => { group(); });`,
  `const make = () => () => { ${testSource('x', "'R1.1'")} };\ndescribe('a', make());`,
  `const all = { group() { ${testSource('x', "'R1.1'")} } };`, `${GROUP.replace('group()', 'group(n)')}\ndescribe('a', () => group(1));`,
];

describe('a suite callback passed by name', () => {
  it('gives its tests the path of that suite, and a problem by key when no one path is certain', { meta: { guards: ['R262.3'] } }, () => {
    const named = (title: string) => `${GROUP}\ndescribe('${title}', group);`;
    expect(paths(named('a'))).toEqual([['a']]);
    expect(judged(named('a'), named('b'))).toEqual([expect.stringMatching(/^R1\.1 .*changed describe path/)]);
    expect(paths(`describe('o', () => { const inner = () => { ${testSource('x', "'R1.1'")} };\n describe('i', { timeout: 1 }, inner); });`)).toEqual([['o', 'i']]);
    expect(paths(`${GROUP}\nfunction outer() { describe('i', group); }\ndescribe('o', outer);`)).toEqual([['o', 'i']]);
    UNREAD.forEach((text) => {
      expect(guardsOf(text), text).toEqual([]);
      expect(messages(text).join(), text).toMatch(/^R1\.1 .*the suites around this test cannot be read/);
    });
    expect(paths(`describe('a', () => { [1].forEach(() => { ${testSource('x', "'R1.1'")} }); });`)).toEqual([['a']]);
  });
});
