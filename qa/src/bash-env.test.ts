import { describe, expect, it } from 'vitest';
import { readVars, startVars } from './bash-env';
import { PATTERN } from './bash-vars';

const after = (...segments: string[]) => segments.reduce((vars, s) => readVars(vars, s, true).next, startVars('/h'));
const known = (...segments: string[]) => {
  const { HOME: _home, ...rest } = after(...segments).env;
  return rest;
};
const views = (segment: string, ...before: string[]) => readVars(after(...before), segment, true).texts;
const words = (n: number) => Array.from({ length: n }, (_, i) => `v${i}`).join(' ');

describe('T109 G2: what a segment assigns', () => {
  it.each<[string, Record<string, string[]>]>([
    ['X=a Y=b', { X: ['a'], Y: ['b'] }], ['export X=a', { X: ['a'] }], ['declare -x X=a', { X: ['a'] }],
    ['typeset X=a', { X: ['a'] }], ['local X=a', { X: ['a'] }], ['readonly X=a', { X: ['a'] }], ['X="a  b"', { X: ['a  b'] }],
    ['X=a\\ b', { X: ['a b'] }], ['X=', { X: [''] }], ['X=a # note', { X: ['a'] }], ['{ X=a', { X: ['a'] }], ['X=b) ', { X: ['b'] }], ['A=1 B=${A}', { A: ['1'], B: ['1'] }],
    ['X=a cmd', {}], ['echo X=a', {}], ['X=$(cmd)', {}], ['X=`cmd`', {}], ['X=${Y:-a}', {}], ['X=$Y', {}], ['1X=a', {}],
    ["X='$Y'", { X: ['$Y'] }], ['X="a\nb"', { X: ['a\nb'] }],
  ])('%j', (segment, env) => expect(known(segment)).toEqual(env));

  it.each(['unset X', 'read X', 'read -r X', 'X+=b', 'X=$(cmd)', 'export X=$Z', 'for X', 'for X in $Z'])(
    '%s forgets X and keeps the rest', (segment) => expect(known('X=a', 'K=k', segment)).toEqual({ K: ['k'] }));

  it('carries values into later values, and not out of a pipeline', () => {
    expect(known('A=1', 'B=${A}2', 'C="$B 3"')).toEqual({ A: ['1'], B: ['12'], C: ['12 3'] });
    expect(readVars(startVars('/h'), 'X=a', false).next.env).toEqual({ HOME: ['/h'] });
  });

  it('a for loop takes each item, splitting only unquoted values and marking patterns', () => {
    expect(known('L="a b"', 'for d in $L "$L" c c')).toMatchObject({ d: ['a', 'b', 'a b', 'c'] });
    expect(known('for d in * "*" x[1] {a,b}')).toEqual({ d: [`${PATTERN}*`, '*', `${PATTERN}x[1]`, `${PATTERN}{a,b}`] });
    expect(known("B='{a}'", 'for d in $B')).toMatchObject({ d: ['{a}'] });
    expect(known('L="a \t b"', 'for d in $L')).toMatchObject({ d: ['a', 'b'] });
    expect(known('d=old', 'do :', 'for d in new')).toEqual({ d: ['new'] });
    expect(known('d=old', 'do :', `for d in ${words(129)}`)).toEqual({ d: [] });
    expect(known('for d in a" "b')).toEqual({ d: ['a b'] });
    expect(known('for d in $Z a')).toEqual({ d: ['a'] });
    expect(known(`for d in ${words(128)}`).d).toHaveLength(128);
    expect(known(`for d in ${words(129)}`)).toEqual({ d: [] });
    expect(known(`for d in ${words(129)}`, 'for e in x $d').e).toEqual([]);
  });
});

describe('T109 G2: blocks and subshells', () => {
  it.each(['then X=b', 'else X=b', 'do X=b', '( then X=b', '{ do X=b'])('after %s the old value stays possible', (segment) =>
    expect(known('X=a', segment).X).toContain('a'));

  it.each(['done', 'fi', ' done;', 'fi>log', '} fi', ') done 2'])('%j ends the block', (end) =>
    expect(known('X=a', 'do :', end, 'X=b')).toEqual({ X: ['b'] }));

  it.each(['donex', 'echo done', 'echo fi', 'done-x'])('%s does not', (segment) =>
    expect(known('X=a', 'do :', segment, 'X=b')).toEqual({ X: ['a', 'b'] }));

  it('counts only a keyword that opens a segment, and never below zero', () => {
    expect(known('X=a', 'thenx', 'echo then', 'X=b')).toEqual({ X: ['b'] });
    expect(known('fi', 'X=a', 'do X=b')).toEqual({ X: ['a', 'b'] });
    expect(known('do X=a')).toEqual({ X: ['a'] });
  });

  it.each([['(X=b)'], ['( X=b)'], ['((X=b))'], ['(X=b', 'echo )'], ['( (X=b', 'echo ) )'], ['(cd q', 'X=b)']])(
    'a subshell %j leaves nothing behind', (...segments) => expect(known('X=a', ...segments)).toEqual({ X: ['a'] }));

  it.each(["echo ')'", 'echo "x)"', 'echo \\)', 'echo $(x)', 'f()'])('%s closes nothing', (segment) =>
    expect(known('X=a', '(X=b', segment, 'X=c')).toEqual({ X: ['c'] }));

  it('an inner close keeps the outer subshell open, and a stray close changes nothing', () => {
    expect(known('X=a', '(X=b', '(X=c)')).toEqual({ X: ['b'] });
    expect(known('X=a', 'case q in q)')).toEqual({ X: ['a'] });
    expect(known('X=a', '(X=b', 'echo ) )', 'X=d')).toEqual({ X: ['d'] });
  });
});

describe('T109 G2: what stays possible in a block', () => {
  it('a value too large to follow stays so', () => {
    const big = `for B in ${words(129)}`;
    expect(known(big, 'X=a', 'then X=$B').X).toEqual([]);
    expect(known(big, 'X=$B', 'then X=a').X).toEqual([]);
  });

  it('each close restores the level it closes', () => {
    expect(known('X=a', '(X=b', '(X=c)', 'echo )')).toEqual({ X: ['a'] });
  });
});

describe('T109 G2: the views of a segment', () => {
  it('keeps the text as written and adds the filled one', () => {
    expect(views('rm $X', 'X=a')).toEqual(['rm $X', 'rm a']);
    expect(views('rm x')).toEqual(['rm x']);
  });
  it.each<[string, string]>([
    ['do rm x', 'rm x'], ['then rm x', 'rm x'], ['else rm x', 'rm x'], ['elif rm x', 'rm x'], ['if rm x', 'rm x'],
    ['while rm x', 'rm x'], ['until rm x', 'rm x'], ['if then rm x', 'rm x'], ['( then rm x', '( rm x'], [' do  rm x', ' rm x'],
  ])('drops the keyword of %j', (segment, bare) => expect(views(segment)).toEqual([segment, bare]));

  it('drops no keyword from the middle', () => expect(views('echo do rm x')).toEqual(['echo do rm x']));

  it('fills ~ and an untouched $HOME even as written, but not a reassigned HOME', () => {
    expect(views('ls ~ $HOME')).toEqual(['ls /h /h']);
    expect(views('ls $HOME', 'HOME=/x')).toEqual(['ls $HOME', 'ls /x']);
    expect(views('ls $HOME', 'unset HOME')).toEqual(['ls $HOME']);
  });

  it('says when it cannot follow, and still reads past the keyword', () => {
    expect(readVars(after(`for d in ${words(129)}`), 'do rm $d', true)).toMatchObject({ over: true, texts: ['do rm $d', 'rm $d'] });
  });
});

describe('T109 G2: the command behind timeout', () => {
  it.each<[string, string]>([
    ['timeout 5 rm x', 'rm x'], ['timeout -v -k 3 --signal TERM 5 rm x', 'rm x'], ['timeout --kill-after 3 5 rm x', 'rm x'],
    ['( timeout 5 rm x', '( rm x'], ['A=1 timeout 5 rm x', 'A=1 rm x'], ['nice timeout 5 rm x', 'nice rm x'],
    ['xargs timeout 5 rm', 'xargs rm'], ['/opt/bin/gtimeout  5s  rm x', 'rm x'],
  ])('%j also reads as %j', (segment, bare) => expect(views(segment)).toEqual([segment, bare]));

  it.each(['echo timeout 5 rm x', 'timeoutx 5 rm x', 'mytimeout 5 rm x', 'npm run timeout 5 x'])('%j is read only as written', (segment) =>
    expect(views(segment)).toEqual([segment]));
});
