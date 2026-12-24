import { existsSync, lstatSync, readdirSync, readlinkSync, renameSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import type { Layout } from './types.ts';

export const pointCurrent = (layout: Layout, sha: string | null): void => {
  if (sha === null) { rmSync(layout.current, { force: true }); return; }
  const tmp = `${layout.current}.tmp`;
  if (existsSync(tmp)) unlinkSync(tmp);
  symlinkSync(join(layout.releases, sha), tmp);
  renameSync(tmp, layout.current);
};

export const currentSha = (layout: Layout): string | null => {
  if (!existsSync(layout.current)) return null;
  try { return readlinkSync(layout.current).split('/').pop() ?? null; } catch { return null; }
};

export const pruneReleases = (layout: Layout, keep: readonly string[]): void => {
  const dirs = readdirSync(layout.releases).map((name) => ({ name, mtime: lstatSync(join(layout.releases, name)).mtimeMs }));
  const newest = [...dirs].sort((a, b) => b.mtime - a.mtime).slice(0, 5).map((d) => d.name);
  const kept = new Set([...keep, ...newest]);
  dirs.filter((d) => !kept.has(d.name)).forEach((d) => rmSync(join(layout.releases, d.name), { recursive: true, force: true }));
};
