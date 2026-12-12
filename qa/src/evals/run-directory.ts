// I/O boundary shared by grading, practice and judge evals. mkdir claims a name atomically, so simultaneous runs
// cannot share a folder even when their timestamp and revision are identical.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

export const reserveRunDir = (root: string, name: string): string => {
  mkdirSync(root, { recursive: true });
  for (let suffix = 1; ; suffix += 1) {
    const dir = join(root, suffix === 1 ? name : `${name}-${suffix}`);
    try {
      mkdirSync(dir);
      return dir;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
  }
};
