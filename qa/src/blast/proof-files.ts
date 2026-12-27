import { readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { verificationInput } from './plan';
import type { VerificationProof } from './report-proof';

export const readRunArtifact = (dir: string, path: string): Buffer | undefined => {
  try {
    if (!dir || isAbsolute(path)) return undefined;
    const base = realpathSync(dir);
    const target = resolve(base, path);
    const local = relative(base, target);
    if (!local || local === '..' || local.startsWith('../') || isAbsolute(local)) return undefined;
    return realpathSync(target) === target && statSync(target).isFile() ? readFileSync(target) : undefined;
  } catch { return undefined; }
};

export const verificationProof = (root: string, dir: string, options?: Parameters<typeof verificationInput>[1]): VerificationProof =>
  ({ input: verificationInput(root, options), readArtifact: path => readRunArtifact(dir, path) });
