// Runtime one-way-door guards for automated runs (docs/SPEC-qa.md Rule 4). The child's server never calls these.
import { relative, resolve, isAbsolute } from 'node:path';
import { parseEnv } from 'node:util';

type Env = Record<string, string | undefined>;

// envFileText is the content of .env: a standing ALLOW_SPEND there would approve every later run (review #1).
export const requireSpend = (env: Env, envFileText = ''): void => {
  if (parseEnv(envFileText).ALLOW_SPEND !== undefined) {
    throw new Error('ALLOW_SPEND is set in .env. Remove it: spend is approved for one run, on the command line, after the parent agrees.');
  }
  if (env.ALLOW_SPEND !== '1') {
    throw new Error('This run calls paid model or voice APIs. Set ALLOW_SPEND=1 once the parent has approved the expected cost.');
  }
};

const inside = (dir: string, root: string) => {
  const rel = relative(resolve(root), resolve(dir));
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
};

export const assertScratchDataDir = (dir: string, scratchRoots: readonly string[]): void => {
  if (!scratchRoots.some((root) => inside(dir, root))) {
    throw new Error(`Refusing dataDir ${dir}: automated runs may only write inside a scratch root (${scratchRoots.join(', ')}), never backend/data.`);
  }
};
