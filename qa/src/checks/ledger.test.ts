import { describe, expect, it } from 'vitest';
import { pageCallCheck } from './pages';
import { commentCheck } from './comments';
import { correctionsCheck, parseLedger } from './corrections';
import type { SourceFile } from './types';

const f = (path: string, ...lines: string[]): SourceFile => ({ path, text: lines.join('\n') });
const at = (xs: { path: string; line: number }[]) => xs.map((x) => `${x.path}:${x.line}`);

describe('C4 pageCallCheck: pages render as components', () => {
  it('flags the pre-D13 App that called a page from the PAGES map', () => {
    const preFix = f('web/src/App.tsx', '<Route key={t.path} path={t.path} element={PAGES[t.path] ? PAGES[t.path]() : <Placeholder title={t.zh} />} />');
    expect(at(pageCallCheck.run([preFix]))).toEqual(['web/src/App.tsx:1']);
  });
  it('flags a component called inside JSX braces', () => {
    expect(at(pageCallCheck.run([f('web/src/A.tsx', '<main>{Check()}</main>')]))).toEqual(['web/src/A.tsx:1']);
  });
  it('allows element={<Page />} and lowercase helpers like pageFor()', () => {
    expect(pageCallCheck.run([f('web/src/App.tsx', 'element={pageFor(t.path, t.zh)}', 'element={<Check />}', '{items.map((x) => <Row key={x} />)}')])).toEqual([]);
  });
  it('T56b: flags a page called inside a helper like pageFor, outside any element={…}', () => {
    const inHelper = f('web/src/App.tsx', 'const pageFor = (path: string, title: string) => {', '  const Page = PAGES[path];', '  return Page ? Page() : <Placeholder title={title} />;', '};');
    expect(at(pageCallCheck.run([inHelper]))).toEqual(['web/src/App.tsx:3']);
  });
  it('T56b: flags optional calls of a page: PAGES[path]?.() and Page?.()', () => {
    const optional = f('web/src/App.tsx', '  return PAGES[path]?.() ?? <Placeholder title={title} />;', '  const el = Page?.();');
    expect(at(pageCallCheck.run([optional]))).toEqual(['web/src/App.tsx:1', 'web/src/App.tsx:2']);
  });
  it('T56b: allows hooks, methods, constructors and calls with arguments', () => {
    const fine = f('web/src/a.tsx', 'const tutor = useTutor();', 'w.hideCharacter();', 'const d = new Date();', 'x.Foo();', 'const s = String(n);', 'cleanups[i]();');
    expect(pageCallCheck.run([fine])).toEqual([]);
  });
  it('T57 (C4-2): flags a non-null page call, PAGES[path]!() and Page!()', () => {
    const bang = f('web/src/App.tsx', '  return PAGES[path]!();', '  const el = Page!();');
    expect(at(pageCallCheck.run([bang]))).toEqual(['web/src/App.tsx:1', 'web/src/App.tsx:2']);
  });
  it('T57 (C4-2): flags parenthesized lookups and calls through a page namespace', () => {
    const calls = f('web/src/App.tsx', 'return (PAGES[path])();', 'return Pages.Check();', 'return (Page)();');
    expect(at(pageCallCheck.run([calls]))).toEqual(['web/src/App.tsx:1', 'web/src/App.tsx:2', 'web/src/App.tsx:3']);
    expect(pageCallCheck.run([f('web/src/A.tsx', 'factory(Page)();', 'helpers.Check();', 'Date.now();')])).toEqual([]);
  });
  it('T57 (C4-3, X4-9): allows the built-in globals and a method in element={…}', () => {
    const fine = f('web/src/a.tsx', 'const id = Symbol();', 'const now = Date();', 'throw Error();', 'const o = Object();',
      '<Route element={views.Render()} />', '<Route element={<Page />} />');
    expect(pageCallCheck.run([fine])).toEqual([]);
  });
});

describe('C8 commentCheck: no comments that rationalize a workaround', () => {
  it('flags the phrases in line and block comments', () => {
    const files = [f('backend/src/a.ts', 'const x = 1; // fine for now', '/* temporary workaround */', ' * this hack should be fine')];
    expect(at(commentCheck.run(files))).toEqual(['backend/src/a.ts:1', 'backend/src/a.ts:2', 'backend/src/a.ts:3']);
  });
  it('allows the phrase when the comment cites a correction id, and ignores code and strings', () => {
    const ledger = f('docs/qa/corrections.md', '| R7 | smoke | x | eval | planned: T49 |');
    expect(commentCheck.run([ledger, f('web/src/a.ts', '// for now the cache stays off (R7)', "const label = 'for now';")])).toEqual([]);
  });
  it('review #14: the cited row must exist in the ledger', () => {
    const ledger = f('docs/qa/corrections.md', '| R7 | smoke | x | eval | planned: T49 |');
    expect(at(commentCheck.run([ledger, f('web/src/a.ts', '// for now, see R99')]))).toEqual(['web/src/a.ts:1']);
  });
});

const LEDGER = [
  '## Rules and enforcers',
  '',
  '| Id | Since | Mistake | Level | Enforcer |',
  '|---|---|---|---|---|',
  '| R1 | D13 | Pages called as functions | check | C4 |',
  '| R2 | D27 | Second paid explain call | test | test: web/src/check/view.test.ts :: exKey ignores n |',
  '| R3 | 12-10 | ">" read as "<" | eval | planned: T49 |',
].join('\n');
const TODO_OPEN = '- [ ] **T49 Synthetic grading set** (M)';
const TEST_FILE = f('web/src/check/view.test.ts', "it('exKey ignores n, so …', () => {});");
const base = (claude: string, todo = TODO_OPEN, extra: SourceFile[] = [TEST_FILE]) =>
  [f('docs/qa/corrections.md', claude), f('tasks/todo-qa.md', todo), ...extra];

describe('C5 correctionsCheck: every correction has a live enforcer', () => {
  const c5 = correctionsCheck(['C4']);

  it('parses rows into id, level and enforcers', () => {
    expect(parseLedger(LEDGER)).toEqual([
      { id: 'R1', line: 5, level: 'check', enforcers: ['C4'] },
      { id: 'R2', line: 6, level: 'test', enforcers: ['test: web/src/check/view.test.ts :: exKey ignores n'] },
      { id: 'R3', line: 7, level: 'eval', enforcers: ['planned: T49'] },
    ]);
  });
  it('passes when every enforcer resolves', () => {
    expect(c5.run(base(LEDGER))).toEqual([]);
  });
  it('fails when the ledger table is missing', () => {
    expect(c5.run(base('# no table'))[0].message).toContain('Rules and enforcers');
  });
  it('fails on an unknown check id', () => {
    expect(at(correctionsCheck([]).run(base(LEDGER)))).toEqual(['docs/qa/corrections.md:5']);
  });
  it('fails when the named test is gone', () => {
    expect(at(c5.run(base(LEDGER, TODO_OPEN, [])))).toEqual(['docs/qa/corrections.md:6']);
  });
  it('T57 (X12-11): fails when the named test survives only in a comment', () => {
    const line = f('web/src/check/view.test.ts', "// it('exKey ignores n, so …') was removed\nit('another test', () => {});");
    const block = f('web/src/check/view.test.ts', "/* it('exKey ignores n, so …') */\nit('another test', () => {});");
    expect(at(c5.run(base(LEDGER, TODO_OPEN, [line])))).toEqual(['docs/qa/corrections.md:6']);
    expect(at(c5.run(base(LEDGER, TODO_OPEN, [block])))).toEqual(['docs/qa/corrections.md:6']);
  });
  it('fails when a planned task is already done, because the real enforcer must replace it', () => {
    expect(c5.run(base(LEDGER, '- [x] **T49 Synthetic grading set** (M)'))[0].message).toContain('T49 is done');
  });
  it('fails on a row with no enforcer', () => {
    expect(at(c5.run(base(`${LEDGER}\n| R4 | x | y | docs |  |`)))).toEqual(['docs/qa/corrections.md:8']);
  });
});

// T55: cases the mutation run showed no test pinned down (P1 review #8: the gate's own tests).
describe('T55 mutation gaps: C5', () => {
  const c5 = correctionsCheck(['C4', 'C12']);
  const run = (rows: string[], todo = TODO_OPEN) => c5.run(base(['## Rules and enforcers', ...rows].join('\n'), todo));
  const msgs = (rows: string[], todo?: string) => run(rows, todo).map((x) => x.message);

  it('reads only lines that start with a row id; tolerates no spaces and two-digit ids', () => {
    expect(parseLedger('text | R5 | mid-line | x | C4 |\n|R10|a|b|check|C4|').map((r) => r.id)).toEqual(['R10']);
    expect(parseLedger('| R6  | a | b | check | C4 |')).toHaveLength(1);
  });
  it('splits enforcers on ;, trims them and drops empty ones', () => {
    expect(parseLedger('| R1 | a | b | check |  C4 ;  ; test: a.test.ts :: x  |')[0].enforcers).toEqual(['C4', 'test: a.test.ts :: x']);
  });
  it('a check id must be exactly C<n>', () => {
    expect(msgs(['| R1 | a | b | check | C12 |'])).toEqual([]);
    expect(msgs(['| R1 | a | b | check | C4x |'])).toEqual(['R1: unknown enforcer "C4x" (use C<n>, test: <file> :: <name>, or planned: T<n>)']);
    expect(msgs(['| R1 | a | b | check | xC4 |'])).toHaveLength(1);
  });
  it('test and planned enforcers are read with or without spaces, and nothing may trail them', () => {
    expect(msgs(['| R1 | a | b | test | test:web/src/check/view.test.ts::exKey ignores n |'])).toEqual([]);
    expect(msgs(['| R1 | a | b | eval | planned:T49 |'])).toEqual([]);
    expect(msgs(['| R1 | a | b | eval | planned: T49 later |'])).toEqual(['R1: unknown enforcer "planned: T49 later" (use C<n>, test: <file> :: <name>, or planned: T<n>)']);
  });
  it('a planned task that is in no todo list is named as not open', () => {
    expect(msgs(['| R1 | a | b | eval | planned: T50 |'])).toEqual(['R1: T50 is not an open task in tasks/todo-qa.md']);
  });
  it('findings are C5 findings on docs/qa/corrections.md with a reason, and the check names itself', () => {
    expect(run(['| R4 | x | y | docs |  |'])).toEqual([{ check: 'C5', path: 'docs/qa/corrections.md', line: 2, message: 'R4: no enforcer; a correction without a check will happen again' }]);
    expect(c5.id).toBe('C5');
    expect(c5.title).toBe('Every correction row in docs/qa/corrections.md has a live enforcer');
  });
  it('no ledger file at all asks for the table; no todo list means no planned task is open', () => {
    expect(c5.run([])).toEqual([{ check: 'C5', path: 'docs/qa/corrections.md', line: 1, message: 'add the "## Rules and enforcers" table (see docs/SPEC-qa.md QD7)' }]);
    expect(c5.run([f('docs/qa/corrections.md', '## Rules and enforcers\n| R1 | a | b | eval | planned: T49 |')]).map((x) => x.message)).toEqual(['R1: T49 is not an open task in tasks/todo-qa.md']);
  });
});
