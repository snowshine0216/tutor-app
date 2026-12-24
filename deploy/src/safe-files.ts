import { constants, lstatSync, openSync } from 'node:fs';

export const regularStat = (path: string) => {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw new Error(`refusing a symlink or non-regular file: ${path}`);
  return stat;
};

export const createExclusive = (path: string): number =>
  openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
