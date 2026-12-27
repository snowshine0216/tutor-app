import { realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { verificationInput } from './plan';
import type { VerificationProof } from './report-proof';

const artifactExists = (dir: string, path: string): boolean => {
  try {
    if (!dir || isAbsolute(path)) return false;
    const full = realpathSync(resolve(dir, path));
    const local = relative(realpathSync(dir), full);
    return !!local && local !== '..' && !local.startsWith('../') && !isAbsolute(local) && statSync(full).isFile();
  } catch { return false; }
};

export const verificationProof = (root: string, dir: string, options?: Parameters<typeof verificationInput>[1]): VerificationProof =>
  ({ input: verificationInput(root, options), exists: path => artifactExists(dir, path) });
