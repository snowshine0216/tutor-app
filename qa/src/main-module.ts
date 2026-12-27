import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Whether node was started with this file, also through a linked folder: a gate that thinks it is not would exit 0. */
export const isMainModule = (url: string, started = process.argv[1]): boolean => {
  if (!started) return false;
  try { return realpathSync(started) === realpathSync(fileURLToPath(url)); } catch { return false; }
};
