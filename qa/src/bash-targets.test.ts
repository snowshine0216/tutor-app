import { describe, expect, it } from 'vitest';
import { codeTargets, findDestroys, targetsOf } from './bash-targets';
import { parseSegment } from './shell';

const of = (cmd: string) => targetsOf(parseSegment(cmd));

describe('T109 G2: what a command removes together with everything below it', () => {
  it.each<[string, string[]]>([
    ['rm -r a b', ['a', 'b']], ['rm -R a', ['a']], ['rm -vrf a', ['a']], ['rm --recursive a', ['a']], ['rm --rec a', ['a']],
    ['rm a -r', ['a']], ['rm -r -- -a b', ['-a', 'b']], ['rm -r x -- y', ['x', 'y']],
    ['rm a', []], ['rm -f a', []], ['rm --r a', []], ['rm --preserve-root a', []], ['rm --recursively a', []],
    ['rm a-r', []], ['rm -- -r a', []], ['rm -r-x a', []], ['rm --dir a', []],
  ])('rm: %s', (cmd, targets) => expect(of(cmd)).toEqual(targets));

  it.each<[string, string[]]>([
    ['mv a b', ['a']], ['mv -f a b c', ['a', 'b']], ['mv a', []], ['mv -t d a b', ['a', 'b']], ['mv a -t d b', ['a', 'b']],
    ['mv --target-directory d a b', ['a', 'b']], ['mv --target-directory=d a b', ['a', 'b']], ['mv -td a b', ['a', 'b']],
    ['mv x--target-directory= b', ['x--target-directory=']], ['mv a-tx b', ['a-tx']], ['mv a b{,.bak}', ['a', 'b{,.bak}']],
    ['rsync -a --delete s d', ['d/']], ['rsync --del s d', ['d/']], ['rsync -a s d', []], ['rsync --delete', []], ['rsync --delete s t d', ['d/']], ['find -HL a -delete', ['a']],
    ['rsync --remove-source-files s t d', ['s', 't']], ['rsync -a --delete --remove-source-files s d', ['d/', 's']],
    ['find a b -delete', ['a', 'b']], ['find -delete', ['.']], ['find -H -x a -delete', ['a']], ['find -L -delete', ['.']],
    ['find a ! -name x -delete', ['a']], ['find a \\( -name x \\) -delete', ['a']], ['find a-b c! -delete', ['a-b', 'c!']],
    ['find -delete.d -delete', ['.']], ['find a -name x', []], ['find', []], ['ls -r a', []], ['cp -r a b', []],
  ])('%s', (cmd, targets) => expect(of(cmd)).toEqual(targets));

  it.each(['-delete', '-exec rm {} +', '-execdir  mv {} d \\;', '-exec /bin/shred {} +', '-exec  unlink {} +'])(
    'find %s destroys', (tail) => expect(findDestroys(`find a ${tail}`)).toBe(true));
  it.each(['-deleted', '-exec cat {} +', '-exec rmx {} +', '-name x-delete'])(
    'find %s does not', (tail) => expect(findDestroys(`find a ${tail}`)).toBe(false));
});

describe('T109 G2: flag values, find tests and code calls', () => {
  it.each(['--exclude', '--include', '--filter', '--exclude-from', '--include-from', '-f', '-e', '--rsh'])(
    'rsync: the value of %s is not a path', (flag) => expect(of(`rsync --delete s d ${flag} x`)).toEqual(['d/']));

  it('find reads -Hfoo and foo-H as paths or tests, not as leading options', () => {
    expect(of('find foo-H -delete')).toEqual(['foo-H']);
    expect(of('find -Hq -delete')).toEqual(['.']);
  });

  it('code: the literal folder a recursive removal or a rename is given', () => {
    expect(codeTargets(`shutil.rmtree( 'a' )`)).toEqual(['a']);
    expect(codeTargets(`fs.rmSync("a b", {recursive: true}); fs.renameSync(\`c\`, 'd'); shutil.move ('e')`)).toEqual(['a b', 'c']);
    expect(codeTargets(`shutil.move("e", "f")`)).toEqual(['e']);
    expect(codeTargets(`fs.rmSync('a')`)).toEqual([]);
    expect(codeTargets(`shutil.rmtree(path); print('a')`)).toEqual([]);
  });
});
