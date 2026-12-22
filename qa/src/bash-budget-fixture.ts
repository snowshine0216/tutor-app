// Commands and judgements shared by the two budget test files. Nothing here is ever run.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { cpuMs, expectQuick } from './bash-fixture';
import { classifyCommand, type Decision } from './commands';

// A hook that is cut off does not block the command.
export const timed = (cmd: string, cwd: string): Decision => {
  const from = cpuMs();
  const decision = classifyCommand(cmd, cwd);
  expectQuick(from, cmd.slice(0, 60));
  return decision;
};
export const longName = (root: string) => mkdirSync(join(root, 'long', 'a'.repeat(40)), { recursive: true });
// Each relative `cd` in a subshell doubles the folders, and each level of `$( )` starts from all of them again.
export const relative = '(cd a); (cd b); (cd c); (cd d); ';
const nest = (levels: number, inner: string): string => (levels ? `echo $(${relative}${nest(levels - 1, inner)})` : inner);
export const bomb = `${relative}${nest(4, 'rm -rf x')}`;
export const TOO_LARGE = { decision: 'deny', rule: 'G1', reason: expect.stringMatching(/split/i) };

export const script = [
  'set -e', 'OUT=dist', 'export NODE_ENV=test', 'cd qa && ls', 'cd ..',
  'for f in a b c d e f g h; do echo "$f" >> "$OUT/list.txt"; done',
  "cat > notes.txt <<'EOF'\nrm -rf is only mentioned here\nEOF",
  ...Array.from({ length: 40 }, (_, i) => [
    `cd qa/x`, `LOG=run${i}.log`, `cat "$LOG" | grep -v npm | tail -5`, `rm -f "$OUT/$LOG"`, `cd ../..`,
  ]).flat(),
].join('\n');
