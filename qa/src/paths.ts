// Canonical form of a tool-call target (T107 review #10): the guard classifies this, never the raw string.
import { lstatSync, readlinkSync, realpathSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const MAX_LINKS = 16;
const isLink = (p: string): boolean => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };

/** realpath of the deepest existing ancestor plus the not-yet-existing rest; a dangling symlink is followed by hand. */
const real = (abs: string, links = 0): string => {
  try {
    return realpathSync.native(abs);
  } catch {
    const parent = dirname(abs);
    if (links < MAX_LINKS && isLink(abs)) return real(resolve(parent, readlinkSync(abs)), links + 1);
    return parent === abs ? abs : join(real(parent, links), basename(abs));
  }
};

/** Absolute path with `.`, `..`, duplicate slashes and symlinks resolved; relative input is taken from `base`. */
export const canonicalPath = (p: string, base: string): string => real(resolve(base, p));
