// The reviewed base as the checks see it: C5 takes the whole tree, C10 the copies of the files it baselines.
import { isGuardInput } from '../guards/judge';
import { baselinePaths } from './limits';
import { readBaseTree } from './repo-files';
import type { BaseSnapshot, SourceFile } from './types';

export const baseSnapshot = (root: string, files: readonly SourceFile[]): BaseSnapshot | undefined => {
  const base = readBaseTree(root, isGuardInput);
  if (!base) return undefined;
  const baselined = new Set(baselinePaths(files));
  return { ...base, files: new Map(base.tree.filter((f) => baselined.has(f.path)).map((f) => [f.path, f.text])) };
};
