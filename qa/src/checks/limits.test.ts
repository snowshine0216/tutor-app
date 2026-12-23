import { describe, expect, it } from 'vitest';
import { measureFile } from './limits-measure';
import { BASELINE_PATH, baselinePaths, fixedEntries, formatEntry, inScope, limitsCheck } from './limits';
import { CHECKS, runChecks } from './index';
import type { BaseSnapshot, SourceFile } from './types';

const f = (path: string, ...lines: string[]): SourceFile => ({ path, text: lines.join('\n') });
const body = (n: number) => Array.from({ length: n }, (_, i) => `  const v${i} = ${i};`);
const fn = (name: string, inner: number) => [`const ${name} = () => {`, ...body(inner), '};'];
const base = (...entries: string[]) => f(BASELINE_PATH, '# header', '', ...entries);
const at = (...files: SourceFile[]): BaseSnapshot => ({ rev: 'abc123', files: new Map(files.map(f => [f.path, f.text])) });
const only = (files: SourceFile[], snapshot?: BaseSnapshot) => limitsCheck.run(files, snapshot).map((x) => `${x.path}:${x.line} ${x.message.split(':')[0]}`);
const measured = (path: string, ...lines: string[]) => measureFile(path, lines.join('\n')).map(formatEntry);
const OPEN: Record<string, string> = { if: '  if (a) {', for: '  for (const x of a) {', cb: '  a.map((x) => {', sw: '  switch (a) { default:', try: '  try {' };
const nest = (kinds: string[]) => [...kinds.map((k) => OPEN[k]), '  x();', ...[...kinds].reverse().map((k) => (k === 'cb' ? '  });' : '  }'))];
const wrap = (...inner: string[]) => ['function g(a: any) {', ...inner, '}'];

describe('C10 module limit: 199 lines pass, 200 fail', () => {
  it('passes a 199-line module', () => expect(measured('web/src/a.ts', ...body(199))).toEqual([]));
  it('flags a 200-line module and ignores the final newline', () => {
    expect(measured('web/src/a.ts', ...body(200))).toEqual(['web/src/a.ts :: (module) :: module-lines :: 200']);
    expect(measureFile('web/src/a.ts', `${body(199).join('\n')}\n`)).toEqual([]);
  });
});

describe('C10 function limit: 19 lines pass, 20 fail', () => {
  it('passes a 19-line body and flags a 20-line body, counting braces', () => {
    expect(measured('web/src/a.ts', ...fn('ok', 17))).toEqual([]);
    expect(measured('web/src/a.ts', ...fn('big', 18))).toEqual(['web/src/a.ts :: big :: function-lines :: 20']);
  });
  it('measures declarations, methods, and arrow expression bodies', () => {
    expect(measured('web/src/a.ts', 'function d() {', ...body(19), '}')).toEqual(['web/src/a.ts :: d :: function-lines :: 21']);
    expect(measured('web/src/a.ts', 'class K {', '  m() {', ...body(19), '  }', '}')).toEqual(['web/src/a.ts :: K > m :: function-lines :: 21']);
    expect(measured('web/src/a.ts', 'const e = () => [', ...body(18).map((_, i) => `  ${i},`), '];')).toEqual(['web/src/a.ts :: e :: function-lines :: 20']);
  });
  it('names nested callbacks after their parent and numbers duplicates', () => {
    const out = measured('web/src/a.tsx', 'export function P() {', '  useEffect(() => {', ...body(19), '  });', '  useEffect(() => {', ...body(19), '  });', '}');
    expect(out).toContain('web/src/a.tsx :: P > useEffect#cb :: function-lines :: 21');
    expect(out).toContain('web/src/a.tsx :: P > useEffect#cb #2 :: function-lines :: 21');
  });
  it('parses tsx and names a JSX callback', () => {
    expect(measured('web/src/a.tsx', 'const C = () => <div onClick={() => {', ...body(19), '}} />;')).toContain('web/src/a.tsx :: C > (jsx callback) :: function-lines :: 21');
  });
});

describe('C10 nesting limit: depth 3 passes, depth 4 fails', () => {
  it('passes three levels and flags four', () => {
    expect(measured('web/src/a.ts', ...wrap(...nest(['if', 'for', 'try'])))).toEqual([]);
    expect(measured('web/src/a.ts', ...wrap(...nest(['if', 'for', 'try', 'sw'])))).toEqual(['web/src/a.ts :: g :: nesting :: 4']);
  });
  it('counts nested callbacks as a level', () => {
    expect(measured('web/src/a.ts', ...wrap(...nest(['cb', 'if', 'for'])))).toEqual([]);
    expect(measured('web/src/a.ts', ...wrap(...nest(['cb', 'cb', 'if', 'for'])))).toEqual(['web/src/a.ts :: g :: nesting :: 4']);
  });
  it('does not count else-if chains as deeper', () => {
    const chain = ['  if (a) { x(); } else if (b) { x(); } else if (c) { x(); } else if (d) { x(); } else { x(); }'];
    expect(measured('web/src/a.ts', ...wrap(...chain))).toEqual([]);
  });
  it('starts a new unit at a named nested function', () => {
    const inner = ['  const helper = () => {', ...nest(['if', 'for', 'try']), '  };'];
    expect(measured('web/src/a.ts', ...wrap('  if (a) {', ...inner, '  }'))).toEqual([]);
  });
});

describe('C10 tests and journey specs: describe is a container, an it callback is a function under the hard limit (N15)', () => {
  const spec = (inner: string[]) => ['describe("d", () => {', '  it("long", () => {', ...inner, '  });', '});'];
  it('measures a long it callback in a test file and in a journey spec, but not its describe', { meta: { guards: ['R210.6'] } }, () => {
    expect(measured('web/src/a.test.ts', ...spec(body(30)))).toEqual(['web/src/a.test.ts :: describe("d")#cb > it("long")#cb :: function-lines :: 32']);
    expect(measured('qa/e2e/journeys/j1.spec.ts', ...spec(body(30)))).toEqual(['qa/e2e/journeys/j1.spec.ts :: describe("d")#cb > it("long")#cb :: function-lines :: 32']);
  });
  it('flags the same callback and its describe in a non-test file', () => expect(measured('web/src/a.ts', ...spec(body(30)))).toHaveLength(2));
  it('flags a long helper function in a test file, and a long step callback inside an it', () => {
    expect(measured('web/src/a.test.ts', ...fn('helper', 30))).toEqual(['web/src/a.test.ts :: helper :: function-lines :: 32']);
    expect(measured('qa/e2e/journeys/j1.spec.ts', 'test("t", async () => {', '  await test.step("s", async () => {', ...body(30), '  });', '});')).toEqual([
      'qa/e2e/journeys/j1.spec.ts :: test("t")#cb :: function-lines :: 34',
      'qa/e2e/journeys/j1.spec.ts :: test("t")#cb > test.step("s")#cb :: function-lines :: 32',
    ]);
  });
  it('applies the module limit to tests', () => expect(measured('web/src/a.test.ts', ...body(210))).toEqual(['web/src/a.test.ts :: (module) :: module-lines :: 210']));
});

describe('C10 baseline: new and worse violations fail, listed ones pass, fixed ones are reported', () => {
  const big = f('web/src/a.ts', ...fn('big', 18));
  it('fails a new violation not in the baseline', { meta: { guards: ['R203.1'] } }, () => expect(only([big, base()])).toEqual(['web/src/a.ts:1 big']));
  it('passes a violation at its baseline value', () => expect(only([big, base('web/src/a.ts :: big :: function-lines :: 20')], at(big))).toEqual([]));
  it('fails when a baselined violation got worse', { meta: { guards: ['R203.2'] } }, () => {
    const out = limitsCheck.run([f('web/src/a.ts', ...fn('big', 19)), base('web/src/a.ts :: big :: function-lines :: 20')], at(big));
    expect(out.map((x) => x.message)).toEqual([expect.stringContaining('grew past its baseline of 20')]);
  });
  it('does not fail on a baseline entry that is fixed, but reports it', () => {
    const files = [f('web/src/a.ts', ...fn('small', 3)), base('web/src/a.ts :: big :: function-lines :: 20')];
    expect(limitsCheck.run(files, at(big))).toEqual([]);
    expect(fixedEntries(files)).toEqual([expect.stringContaining('big :: function-lines :: 20 is fixed')]);
  });
  it('reports an entry that shrank and nothing for an unchanged one', () => {
    expect(fixedEntries([big, base('web/src/a.ts :: big :: function-lines :: 25')])).toEqual([expect.stringContaining('is now 20')]);
    expect(fixedEntries([big, base('web/src/a.ts :: big :: function-lines :: 20')])).toEqual([]);
  });
  it('flags a malformed baseline line and treats a missing baseline as empty', () => {
    expect(limitsCheck.run([f('web/src/a.ts', 'const a = 1;'), base('not an entry')])[0].message).toContain('malformed baseline entry');
    expect(only([big])).toEqual(['web/src/a.ts:1 big']);
  });
  it('keys an entry by path, symbol and kind: the same name in another file is new', () => {
    expect(only([f('web/src/b.ts', ...fn('big', 18)), base('web/src/a.ts :: big :: function-lines :: 20')], at(big))).toEqual(['web/src/b.ts:1 big']);
  });
});

describe('C10 baseline provenance: an entry must be a violation the reviewed base already had (N15)', () => {
  const big = f('web/src/a.ts', ...fn('big', 18));
  const messages = (files: SourceFile[], snapshot?: BaseSnapshot) => limitsCheck.run(files, snapshot).map((x) => x.message);
  it('fails an entry the base does not measure, so the baseline cannot launder a new violation', { meta: { guards: ['R210.1'] } }, () => {
    const files = [big, base('web/src/a.ts :: big :: function-lines :: 20')];
    expect(messages(files, at(f('web/src/a.ts', ...fn('big', 3))))).toEqual([expect.stringContaining('exceeds the code limits')]);
  });
  it('fails an entry whose value is raised above what the base measures', { meta: { guards: ['R210.2'] } }, () => {
    const files = [f('web/src/a.ts', ...fn('big', 22)), base('web/src/a.ts :: big :: function-lines :: 24')];
    expect(messages(files, at(big))).toEqual([expect.stringContaining('grew past its baseline of 20')]);
  });
  it('fails an entry for a file the base does not have', { meta: { guards: ['R210.3'] } }, () => {
    expect(messages([big, base('web/src/a.ts :: big :: function-lines :: 20')], at())).toEqual([expect.stringContaining('exceeds the code limits')]);
  });
  it('passes a lowered entry and a removed one', { meta: { guards: ['R210.4'] } }, () => {
    const worse = f('web/src/a.ts', ...fn('big', 23));
    expect(only([worse, base('web/src/a.ts :: big :: function-lines :: 20')], at(worse))).toEqual(['web/src/a.ts:1 big']);
    expect(messages([big, base('web/src/a.ts :: big :: function-lines :: 20')], at(worse))).toEqual([]);
    expect(messages([f('web/src/a.ts', ...fn('small', 3)), base()], at(worse))).toEqual([]);
  });
  it('with no reviewed base, fails closed as UNPROVEN while the baseline has entries', { meta: { guards: ['R210.5'] } }, () => {
    const out = limitsCheck.run([big, base('web/src/a.ts :: big :: function-lines :: 20')]);
    expect(out).toEqual([{ integrity: true, check: 'C10', path: BASELINE_PATH, line: 1, message: expect.stringContaining('UNPROVEN') }]);
    expect(messages([f('web/src/a.ts', 'const a = 1;'), base()])).toEqual([]);
  });
  it('reads base copies separately and never lints them as branch code', () => {
    expect(only([f('web/src/a.ts', 'const a = 1;'), base()], at(big))).toEqual([]);
  });
  it('a finding names C10 and the source file, and branch code is never read as the base', () => {
    const out = limitsCheck.run([big, base('web/src/a.ts :: big :: function-lines :: 20')], at());
    expect(out).toEqual([expect.objectContaining({ check: 'C10', path: big.path, line: 1, message: expect.stringContaining('exceeds the code limits') })]);
  });
  it('lists each file the baseline names once, for the base reader', () => {
    const text = base('web/src/a.ts :: big :: function-lines :: 20', 'web/src/a.ts :: big :: nesting :: 4', 'web/src/b.ts :: g :: function-lines :: 21');
    expect(baselinePaths([text])).toEqual(['web/src/a.ts', 'web/src/b.ts']);
  });
  it('hides base copies from every other check', () => {
    const focused = f('web/src/a.test.ts', `${['it', 'on' + 'ly'].join('.')}("x", () => {});`);
    expect(runChecks(CHECKS, [focused]).map((x) => x.check)).toContain('C7');
    expect(runChecks(CHECKS, [base()], at(focused)).map((x) => x.check)).not.toContain('C7');
  });
});

describe('C10 scope and registration', () => {
  it('reads shared, backend, web and qa .ts/.tsx, skipping generated, dist, node_modules and .stryker-tmp', () => {
    const ok = ['shared/src/a.ts', 'backend/src/a.ts', 'web/src/A.tsx', 'qa/src/a.ts'];
    const no = ['docs/a.ts', 'web/dist/a.ts', 'web/node_modules/x/a.ts', 'qa/.stryker-tmp/a.ts', 'shared/src/generated/a.ts', 'web/src/a.d.ts', 'web/src/a.mjs'];
    expect(ok.every(inScope)).toBe(true);
    expect(no.some(inScope)).toBe(false);
  });
  it('is registered as C10 and a violation carries the check id and message', () => {
    expect(CHECKS.map((c) => c.id)).toContain('C10');
    const x = limitsCheck.run([f('web/src/a.ts', ...fn('big', 18))])[0];
    expect(x).toMatchObject({ check: 'C10', path: 'web/src/a.ts', line: 1 });
    expect(x.message).toContain('function-lines 20 (limit 19)');
  });
});

describe('C10 allowances', () => {
  const path = 'web/src/a.ts';
  const big = f(path, '', ...fn('big', 18));
  const raised = base('web/src/a.ts :: big :: function-lines :: 24');
  it('notes loose and stale entries after merge', { meta: { guards: ['R212.1'] } }, () => {
    const files = [big, raised];
    expect(limitsCheck.run(files, at(big))).toEqual([]);
    expect(fixedEntries(files)).toEqual([expect.stringContaining('lower it')]);
    const stale = [raised];
    expect(limitsCheck.run(stale, at())).toEqual([]);
    expect(fixedEntries(stale)).toEqual([expect.stringContaining('remove it')]);
  });
  it('flags growth despite a raised entry', { meta: { guards: ['R212.2'] } }, () => {
    const files = [f(path, '', ...fn('big', 19)), raised];
    expect(only(files, at(big))).toEqual(['web/src/a.ts:2 big']);
    expect(limitsCheck.run(files, at(big))[0].message).toContain('grew past its baseline of 20');
  });
  it('flags new code despite an invented entry', { meta: { guards: ['R212.3'] } }, () => {
    const files = [big, raised];
    expect(only(files, at())).toEqual(['web/src/a.ts:2 big']);
    expect(limitsCheck.run(files, at())[0].message).toContain('exceeds the code limits');
  });
});
