import { describe, expect, it } from 'vitest';
import { pageCallCheck } from './pages';
import { commentCheck } from './comments';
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
  // A string, so this declaration is a fixture and not one of the suite's guards.
  const guard = f('qa/src/a.test.ts', "it('t', { meta: { guards: ['R7.1'] } }, () => { expect(1).toBe(1); });");

  it('flags the phrases in line and block comments', () => {
    const files = [f('backend/src/a.ts', 'const x = 1; // fine for now', '/* temporary workaround */', ' * this hack should be fine')];
    expect(at(commentCheck.run(files))).toEqual(['backend/src/a.ts:1', 'backend/src/a.ts:2', 'backend/src/a.ts:3']);
  });
  it('allows the phrase when the comment cites a correction id, and ignores code and strings', () => {
    expect(commentCheck.run([guard, f('web/src/a.ts', '// for now the cache stays off (R7)', "const label = 'for now';")])).toEqual([]);
  });
  it('review #14: the cited correction must be declared by a guard', () => {
    expect(at(commentCheck.run([guard, f('web/src/a.ts', '// for now, see R99')]))).toEqual(['web/src/a.ts:1']);
  });
});
