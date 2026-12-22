// Pure: where the program behind `sudo`, `env`, `xargs` and the like starts (T109 G2). An option that takes a value is
// listed here, so that the value is never read as the program.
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
const option = (wrapper: Wrapper, words: readonly string[], i: number) => {
  const word = words[i]!;
  const long = word.startsWith('--');
  const at = long ? word.indexOf('=') : [...word].findIndex((c, k) => k > 0 && wrapper.values.includes(c));
  const name = long ? word.slice(0, at < 0 ? word.length : at) : `-${at < 0 ? '' : word[at]}`;
  const attached = at < 0 ? '' : word.slice(at + 1);
  const takes = long ? at < 0 && !!wrapper.long?.includes(name) : at >= 0 && !attached;
  const value = takes ? words[i + 1] : attached;
  const split = wrapper === WRAPPERS.get('env') && (name === '-S' || name === '--split-string') ? value : undefined;
  return { used: takes ? 2 : 1, split };
};

type Prefix = { words: readonly string[]; at: number; envs: readonly string[]; viaXargs: boolean };
type Reading = Prefix & { wrapper?: Wrapper; operands: number; ended: boolean };
const ENV_ASSIGN = /^[A-Za-z_]\w*=/;

// The next word of the prefix taken in, or undefined at the program.
const step = (r: Reading, split: (line: string) => string[]): Reading | undefined => {
  const word = r.words[r.at]!;
  if (ENV_ASSIGN.test(word)) return { ...r, at: r.at + 1, envs: [...r.envs, word] };
  const name = word.split('/').pop()!;
  const found = WRAPPERS.get(name);
  if (found) return { ...r, at: r.at + 1, wrapper: found, operands: found.operands ?? 0, ended: false, viaXargs: r.viaXargs || name === 'xargs' };
  if (r.wrapper && !r.ended && word.startsWith('-')) {
    if (word === '--') return { ...r, at: r.at + 1, ended: true };
    const read = option(r.wrapper, r.words, r.at);
    if (read.split === undefined) return { ...r, at: r.at + read.used };
    return { ...r, words: [...r.words.slice(0, r.at), ...split(read.split), ...r.words.slice(r.at + read.used)] };
  }
  return r.operands ? { ...r, at: r.at + 1, operands: r.operands - 1 } : undefined;
};

export const unwrap = (tokens: readonly string[], split: (line: string) => string[]): Prefix => {
  let reading: Reading = { words: tokens, at: 0, envs: [], viaXargs: false, operands: 0, ended: false };
  while (reading.at < reading.words.length) {
    const next = step(reading, split);
    if (!next) break;
    reading = next;
  }
  return reading;
};
