// What the callback leans on is reviewed too: a check's run, the rows of a table, the helpers of the same file.
import { describe, expect, it } from 'vitest';
import { CHECK_FILE, FILE, meta } from './fixture';
import { judgeCandidate } from './judge';

const judged = (was: string, now: string, path = FILE) => {
  const { problems, notes, candidate } = judgeCandidate([{ path, text: was }], [{ path, text: now }]);
  return { problems: [...problems, ...candidate.problems.map((p) => `${p.key} ${p.message}`)], notes };
};
const note = (what: string, path = FILE) => ({ problems: [], notes: [`R1.1 (${path}): ${what}`] });
const clean = { problems: [], notes: [] };
const check = (run: string, before = '') => `${before}\nexport const c = { id: 'C1', guards: ['R1.1'], ${run} };`;
const RUN = 'run: (files) => files.filter(bad)';
const BROKEN = ['run: () => []', 'run: () => {}', 'run(files) { files.map(bad); return []; }', 'run: imported', 'run: make(1)', 'run'];
const table = (rows: string, before = '') => `${before}\nit.each(${rows})('a %s', ${meta("'R1.1'", ", cases: ['a 1', 'a 2']")}, (x) => { expect(x).toBe(x); });`;
const suite = (rows: string) => `describe.each(${rows})('d %s', (n) => { it('t', ${meta("'R1.1'", ", cases: ['d 1 t']")}, () => { expect(n).toBe(n); }); });`;
const helper = (body: string) => `const deep = (x) => ${body};\nfunction verify(x) { expect(deep(x)).toBe(1); }\nit('t', ${meta("'R1.1'")}, () => { verify(2); });`;

describe('a reviewed note or problem for what a guard depends on', () => {
  it('covers a check run, table rows and same-file helpers, whatever the layout', { meta: { guards: ['R242.4'] } }, () => {
    const at = note('body changed', CHECK_FILE);
    expect(judged(check(RUN), check('run: (files) => files.filter(other)'), CHECK_FILE)).toEqual(at);
    expect(judged(check('run', 'const run = (f) => f.filter(bad);'), check('run', 'const run = (f) => f.slice(9);'), CHECK_FILE)).toEqual(at);
    expect(judged(check(RUN), check(`// why\n  ${RUN},`), CHECK_FILE)).toEqual(clean);
    BROKEN.forEach((run) => expect(judged(check(RUN), check(run), CHECK_FILE).problems.join(), run).toMatch(/R1\.1 the run of this check/));
    expect(judged(table('[1, 2]'), table('[1, 1]'))).toEqual(note('its table rows changed'));
    expect(judged(table('T', 'const T = [1, 2];'), table('T', 'const T = [1, 1];'))).toEqual(note('its table rows changed'));
    expect(judged(table('[1, 2]'), table('[\n 1, // one\n 2,\n]'))).toEqual(clean);
    expect(judged(suite('[1]'), suite('[0 + 1]'))).toEqual(note('its table rows changed'));
    expect(judged(helper('x'), helper('1'))).toEqual(note('a helper it calls changed'));
    expect(judged(helper('x'), helper('/* same */ (x)'))).toEqual(clean);
  });
});
