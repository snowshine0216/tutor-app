import { describe, expect, it } from 'vitest';
import { expand, expandTilde, isLiteral, uncommented } from './bash-vars';

const texts = (raw: string, env: Record<string, string[]>) => expand(raw, env).texts;
const many = (n: number) => Array.from({ length: n }, (_, i) => `v${i}`);

describe('T109 G2: expand reads quotes the way the shell does', () => {
  it.each<[string, string]>([
    ['$X', 'a b'], ['${X}y', 'a by'], ['"$X"', '"a b"'], ["'$X'", "'$X'"], ['\\$X', '\\$X'], ['"\\$X"', '"\\$X"'],
    [`"it's $X"`, `"it's a b"`], [`"a'b" '$X' $X`, `"a'b" '$X' a b`], ['"$Y" $X', '"$Y" a b'], ['"open $X', '"open a b'], [`"a\\"b" '$X'`, `"a\\"b" '$X'`],
  ])('%s', (raw, out) => expect(texts(raw, { X: ['a b'] })).toEqual([out]));

  it('escapes what a value would otherwise add to the syntax', () => {
    const value = `;&|<>(){}#'"\\$\``;
    expect(texts('$V', { V: [value] })).toEqual([[...value].map(c => `\\${c}`).join('')]);
    expect(texts('"$V"', { V: [value] })).toEqual([`";&|<>(){}#'\\"\\\\\\$\\\`"`]);
    expect(texts('$V', { V: ['a\nb'] })).toEqual(['a b']);
  });

  it('gives every combination, and each name one value at a time', () => {
    expect(texts('$A$B-$A', { A: ['1', '2'], B: ['x', 'y'] })).toEqual(['1x-1', '1y-1', '2x-2', '2y-2']);
    expect(expand('$Z', {})).toEqual({ texts: ['$Z'], over: false });
  });

  it('is over past 128 combinations or 4096 characters, not at them', () => {
    expect(expand('$A $B', { A: many(2), B: many(64) }).texts).toHaveLength(128);
    expect(expand('$A $B', { A: many(12), B: many(12) })).toEqual({ texts: [], over: true });
    expect(expand('$A', { A: many(129) })).toEqual({ texts: [], over: true });
    expect(expand('$A', { A: [] })).toEqual({ texts: [], over: true });
    expect(expand('$A', { A: ['x'.repeat(4096)] }).over).toBe(false);
    expect(expand('$A', { A: ['x', 'x'.repeat(4097)] })).toEqual({ texts: [], over: true });
  });
});

describe('T109 G2: isLiteral, comments and ~', () => {
  it.each(['a', "'$a'", "'`'", '\\$a', '"a"'])('%s is literal', raw => expect(isLiteral(raw)).toBe(true));
  it.each(['$a', '"$a"', '${a:-b}', '$(a)', '`a`', '"`a`"', 'x$', 'a $b'])('%s is not', raw => expect(isLiteral(raw)).toBe(false));

  it.each<[string, string]>([
    ['a # b', 'a '], ['#all', ''], ['a;#b\nc', 'a;\nc'], ['a#b', 'a#b'], ["'# x' y", "'# x' y"], ['"\\" # x"', '"\\" # x"'],
    ['\\# x', '\\# x'], ["'a # b' c", "'a # b' c"], ['"a\\"b # c"', '"a\\"b # c"'],
  ])('uncommented %s', (raw, out) => expect(uncommented(raw)).toBe(out));

  it.each<[string, string]>([
    ['~', '/h'], ['~/a', '/h/a'], ['X=~/a', 'X=/h/a'], ['a >~/b', 'a >/h/b'], ['cd ~;', 'cd /h;'], ['(cd ~)', '(cd /h)'],
    ['a~ ~bob', 'a~ ~bob'], [`'~' "~" \\~`, `'~' "~" \\~`], ["' ~ '", "' ~ '"], ['" ~ "', '" ~ "'], ['"a\\" ~ "', '"a\\" ~ "'],
  ])('tilde %s', (raw, out) => expect(expandTilde(raw, '/h')).toBe(out));

  it('quotes a home folder that is not one plain word', () => {
    expect(expandTilde('~/a', '/my home')).toBe("'/my home'/a");
    expect(expandTilde('~', "/o'x")).toBe(`'/o'\\''x'`);
    expect(expandTilde('~', '/a.b-c_d/e')).toBe('/a.b-c_d/e');
    expect(expandTilde('~', '/a b/c')).toBe("'/a b/c'");
  });
});
