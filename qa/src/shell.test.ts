import { describe, expect, it } from 'vitest';
import { extractHeredocs, nestedCommands, parseSegment, splitCommand, tokenize } from './shell';

describe('extractHeredocs', () => {
  it('lifts each heredoc body out and leaves a numbered marker', () => {
    const r = extractHeredocs("cat > a.md <<'EOF'\nit's text; rm -rf x\nEOF\necho done");
    expect(r).toEqual({ text: 'cat > a.md <<__HEREDOC0__\necho done', bodies: ["it's text; rm -rf x"] });
  });
  it('leaves an unterminated << alone, and ignores here-strings', () => {
    expect(extractHeredocs('echo "a << b"').bodies).toEqual([]);
    expect(extractHeredocs('cat <<< "x"').bodies).toEqual([]);
  });
});

describe('splitCommand', () => {
  it('splits pipelines on && || ; & and newlines, and segments on |, but not inside quotes or $( )', () => {
    expect(splitCommand('a && b | c; d "x;y" || e $(f; g) 2>&1 &\nh')).toEqual([['a'], ['b', 'c'], ['d "x;y"'], ['e $(f; g) 2>&1'], ['h']]);
  });
  it('T57: >| is a redirect (noclobber override), not a pipe', () => {
    expect(splitCommand('echo x >| out.txt | wc -l')).toEqual([['echo x >| out.txt', 'wc -l']]);
  });
  it('joins backslash-newline continuations outside single quotes', () => {
    expect(splitCommand('rm -rf \\\nbackend')).toEqual([['rm -rf backend']]);
    expect(splitCommand('rm -rf "back\\\nend"')).toEqual([['rm -rf "backend"']]);
    expect(splitCommand("echo 'a\\\nb'")).toEqual([["echo 'a\\\nb'"]]);
  });
});

describe('tokenize and parseSegment', () => {
  it('drops quotes and keeps their content', () => {
    expect(tokenize(`git commit -m "a b" 'c'`)).toEqual(['git', 'commit', '-m', 'a b', 'c']);
  });
  it('finds the program after env assignments, wrappers and a subshell paren', () => {
    expect(parseSegment('(FOO=1 sudo -E rm -rf x')).toMatchObject({ envs: ['FOO=1'], program: 'rm', args: ['-rf', 'x'] });
    expect(parseSegment('xargs -0 rm')).toMatchObject({ program: 'rm', viaXargs: true });
  });
  it('joins backslash-newline continuations in tokenize outside single quotes', () => {
    expect(tokenize('rm -rf \\\nbackend')).toEqual(['rm', '-rf', 'backend']);
    expect(tokenize('rm -rf back\\\nend')).toEqual(['rm', '-rf', 'backend']);
    expect(tokenize('rm -rf "back\\\nend"')).toEqual(['rm', '-rf', 'backend']);
    expect(tokenize("echo 'a\\\nb'")).toEqual(['echo', 'a\\\nb']);
    expect(tokenize('a\\\\\nb')).toEqual(['a\\', 'b']);
  });
});

describe('nestedCommands', () => {
  it('returns $( ), backtick and sh -c bodies', () => {
    expect(nestedCommands(parseSegment('echo "$(rm x)" `ls y`'))).toEqual(['rm x', 'ls y']);
    expect(nestedCommands(parseSegment('bash -c "cd b && rm d"'))).toEqual(['cd b && rm d']);
  });
});

describe('nestedCommands: -c in a cluster, and eval', () => {
  const nested = (cmd: string) => nestedCommands(parseSegment(cmd));
  it('reads the first word after the flag that is not an option', () => {
    expect(nested('bash -lc "npm test"')).toEqual(['npm test']);
    expect(nested('bash -o pipefail -cx -e "a b"')).toEqual(['a b']);
    expect(nested("bash -c 'echo 1'")).toEqual(['echo 1']);
    expect(nested("bash -lc -e 'echo 1'")).toEqual(['echo 1']);
    expect(nested("bash -c 'echo 1' -c -e 'echo 2'")).toEqual(['echo 1', 'echo 2']);
    expect(nested("bash -c -c 'echo 1'")).toEqual(['echo 1', 'echo 1']);
    expect(nested('bash -c -e')).toEqual([]);
  });
  it('takes no other option for -c', () => {
    expect([nested('bash --norc x.sh'), nested('bash -c1 x'), nested('bash x.sh')]).toEqual([[], [], []]);
  });
  it('joins the words of eval with spaces', () => {
    expect(nested('eval ls -a')).toEqual(['ls -a']);
  });
});
