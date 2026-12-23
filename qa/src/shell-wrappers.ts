// Pure: where the program behind `sudo`, `env`, `xargs` and the like starts (T109 G2). An option that takes a value is
// listed here, so that the value is never read as the program.
import { spend } from './bash-memo';

type Wrapper = { values: string; long?: readonly string[]; operands?: number };
const TIMEOUT: Wrapper = { values: 'sk', long: ['--signal', '--kill-after'], operands: 1 };
const WRAPPERS = new Map<string, Wrapper>(Object.entries({
  sudo: {
    values: 'CDRTUghprtu',
    long: ['--chdir', '--chroot', '--close-from', '--command-timeout', '--group', '--host', '--other-user', '--prompt', '--role', '--type', '--user'],
  },
  env: { values: 'CPSu', long: ['--chdir', '--split-string', '--unset'] },
  xargs: { values: 'EIJLPRSadns', long: ['--arg-file', '--delimiter', '--max-args', '--max-chars', '--max-procs', '--process-slot-var'] },
  nice: { values: 'n', long: ['--adjustment'] },
  exec: { values: 'a' },
  time: { values: 'fo', long: ['--format', '--output'] },
  stdbuf: { values: 'eio', long: ['--error', '--input', '--output'] },
  timeout: TIMEOUT,
  gtimeout: TIMEOUT,
  nohup: { values: '' },
  command: { values: '' },
  '!': { values: '' },
}));

// One option word: how many words it takes, and the command line `env -S` splits its value into.
const option = (wrapper: Wrapper, word: string, after: string | undefined) => {
  const long = word.startsWith('--');
  const at = long ? word.indexOf('=') : [...word].findIndex((c, k) => k > 0 && wrapper.values.includes(c));
  const name = long ? word.slice(0, at < 0 ? word.length : at) : `-${at < 0 ? '' : word[at]}`;
  const attached = at < 0 ? '' : word.slice(at + 1);
  const takes = long ? at < 0 && !!wrapper.long?.includes(name) : at >= 0 && !attached;
  const value = takes ? after : attached;
  const split = wrapper === WRAPPERS.get('env') && (name === '-S' || name === '--split-string') ? value : undefined;
  return { used: takes ? 2 : 1, split };
};

type Prefix = { words: readonly string[]; at: number; envs: readonly string[]; viaXargs: boolean };
type Reading = { wrapper?: Wrapper; operands: number; ended: boolean };
// What one step takes: that many words, and what it learns from them.
type Taken = { used: number; reading: Reading; env?: string; xargs?: boolean; split?: string };
const ENV_ASSIGN = /^[A-Za-z_]\w*=/;

// The next word of the prefix, or undefined at the program.
const step = (r: Reading, word: string, after: string | undefined): Taken | undefined => {
  if (ENV_ASSIGN.test(word)) return { used: 1, reading: r, env: word };
  const name = word.split('/').pop()!;
  const found = WRAPPERS.get(name);
  if (found) return { used: 1, reading: { wrapper: found, operands: found.operands ?? 0, ended: false }, xargs: name === 'xargs' };
  if (r.wrapper && !r.ended && word.startsWith('-')) {
    if (word === '--') return { used: 1, reading: { ...r, ended: true } };
    return { ...option(r.wrapper, word, after), reading: r };
  }
  return r.operands ? { used: 1, reading: { ...r, operands: r.operands - 1 } } : undefined;
};

const prependSplit = (left: string[], line: string, split: (line: string) => string[]) => {
  spend(Math.ceil(line.length / 10));
  for (const word of split(line).reverse()) left.push(word);
};

// The words still to read are kept last-first and changed in place: copying them at every step takes time in their
// number squared. What `env -S` splits off is read next, and costs its length, since it may hold another `-S`.
export const unwrap = (tokens: readonly string[], split: (line: string) => string[]): Prefix => {
  const left = tokens.toReversed();
  const done: string[] = [];
  const envs: string[] = [];
  let reading: Reading = { operands: 0, ended: false };
  let viaXargs = false;
  while (left.length) {
    const next = step(reading, left.at(-1)!, left.at(-2));
    if (!next) break;
    const taken = left.splice(Math.max(0, left.length - next.used)).reverse();
    if (next.split === undefined) done.push(...taken);
    else prependSplit(left, next.split, split);
    if (next.env !== undefined) envs.push(next.env);
    reading = next.reading;
    viaXargs ||= !!next.xargs;
  }
  return { words: done.concat(left.reverse()), at: done.length, envs, viaXargs };
};
