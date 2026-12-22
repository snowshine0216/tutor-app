// What follows `&&` or `||` may not run, so what was true before stays possible (T109 G2). Strings only: nothing runs.
import { describe, expect, it } from 'vitest';
import { allows, checkout, denies } from './bash-fixture';
import { classifyCommand } from './commands';

const DATA = 'X=backend/data; ';

describe('T109 G2: a conditional command may not have run', () => {
  it('keeps the value or folder from before it', { meta: { guards: ['R240.1'] } }, () => {
    const { root } = checkout();
    expect(classifyCommand(`${DATA}false && X=/tmp; rm -rf $X`, root)).toMatchObject({ rule: 'G1', decision: 'deny' });
    denies(root, ...['false && X=/tmp', 'true || X=/tmp', 'false && export X=/tmp', 'false && unset X', 'false &&\n X=/tmp',
      'false && X=/tmp && echo', 'false && { echo; X=/tmp; }', 'test -f y && X=/tmp || echo no'].map(mid => `${DATA}${mid}; rm -rf $X`));
    denies(root, ...['false && cd /tmp', 'true || cd /tmp', 'false && (true) && cd /tmp', 'false && { true; cd /tmp; }',
      'false && if true; then cd /tmp; fi'].map(mid => `cd backend; ${mid}; rm -rf data`));
  });

  it('keeps it past every kind of block, a comment, and a value too large to follow', () => {
    const { root } = checkout();
    denies(root, ...['if true; then X=/tmp; echo; fi', 'for i in a; do echo; done', 'while x; do cd /tmp; done', 'case a in a) cd /tmp;; esac']
      .map(body => `cd backend; false && ${body}; rm -rf data`));
    denies(root, `${DATA}false &&\n# note\nX=/tmp; rm -rf $X`, `${DATA}false && cd qa || return; rm -rf $X`,
      `${DATA}false && cd qa || echo exit; rm -rf $X`,
      `X=x; ${'X=$X$X$X$X$X$X$X$X; '.repeat(5)}false && X=/tmp; rm $X`, `X=v; ${Array.from({ length: 130 }, (_, i) => `false && X=v${i}; `).join('')}rm $X`);
  });

  it('reads a chain that did run as it is written', () => {
    const { root } = checkout();
    allows(root, 'cd dist && rm -rf *', 'cd qa && ls; cd .. && rm -rf dist', 'npm run build && cd dist && rm -rf *',
      `${DATA}true && X=/tmp && rm -rf $X`, 'true && (cd dist; rm -rf *)', 'true && { cd dist; rm -rf *; }',
      'cd dist || exit 1; rm -rf *', 'mkdir -p dist && cd dist || exit 1; rm -rf *', 'X=/tmp/a; false && X=/tmp/b; rm -rf $X',
      'ls dist && echo ok || echo no; rm -rf dist');
    // A later `cd` fails in the folder the chain would have been skipped in, and leaves the shell there.
    allows(root, 'mkdir -p qa/x && cd qa/x\ncd ../../dist\ncd ../qa\necho x > notes.txt');
  });
});
