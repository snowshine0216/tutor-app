import { describe, expect, it } from 'vitest';
import { extract } from './extract';
import { migrate } from './migrate';
import { A, FILES, input, RUN } from './migrate-fixture';
import { wrapCases } from './wrap-cases';

const names = (n: number) => Array.from({ length: n }, (_, i) => `'row number ${i} of the table'`);
const line = (n: number) => `  it.each(rows)('t %s', { meta: { guards: ['R1.1'], cases: [${names(n).join(', ')}] } }, (v) => {`;
const text = (n: number) => ["describe('s', () => {", line(n), '    expect(v).toBe(v);', '  });', '});'].join('\n');
const file = (t: string) => ({ path: 'qa/src/a.test.ts', text: t });
const casesIn = (t: string) => extract([file(t)]).guards[0].cases;

describe('long cases lists are written over several lines', () => {
  it('packs names into lines of at most 120 columns, indented under the declaration', () => {
    const lines = wrapCases(file(text(12))).split('\n');
    expect(lines[1]).toBe("  it.each(rows)('t %s', { meta: { guards: ['R1.1'], cases: [");
    expect(lines.slice(2, -4).every((l) => /^ {4}'.*',$/.test(l) && l.length <= 120)).toBe(true);
    expect(lines[2].split("', '").length).toBeGreaterThan(1);
    expect(lines.at(-4)).toBe('  ] } }, (v) => {');
    expect(casesIn(lines.join('\n'))).toEqual(casesIn(text(12)));
  });

  it('leaves a short line, and a list that is already wrapped, as they are', () => {
    expect(wrapCases(file(text(2)))).toBe(text(2));
    const once = wrapCases(file(text(12)));
    expect(wrapCases(file(once))).toBe(once);
  });

  it('keeps one line where wrapping would break a code limit', () => {
    const full = `${text(12)}\n${'\n'.repeat(190)}const last = 1;`;
    expect(wrapCases(file(full))).toBe(full);
  });
});

describe('migrate wraps', () => {
  const long = 'z'.repeat(80);
  const run = [...RUN, { ...RUN[3], name: `outer row ${long}` }, { ...RUN[3], name: `outer row ${long}2` }];

  it('writes a long list over several lines and changes nothing the second time', () => {
    const { changed, problems } = migrate(input({ run }));
    expect(problems).toEqual([]);
    expect(changed.find((f) => f.path === A)!.text).toContain("cases: [\n");
    const after = FILES.map((f) => changed.find((c) => c.path === f.path) ?? f);
    const added = after[0].text.split('\n').length - FILES[0].text.split('\n').length;
    const moved = run.map((r) => (r.line > 7 ? { ...r, line: r.line + added } : r));
    expect(migrate(input({ run: moved, files: after }))).toMatchObject({ changed: [], problems: [] });
  });
});
