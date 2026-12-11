// Runtime one-way-door guards for automated runs (docs/SPEC-qa.md Rule 4). The child's server never calls these.
import { relative, resolve, isAbsolute } from 'node:path';

type Env = Record<string, string | undefined>;

export const requireSpend = (env: Env): void => {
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
