// The only file-system reader: tracked and untracked-but-not-ignored sources, read as text.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWorld } from './world';
import type { World } from './types';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const WANTED = /^(?:(?:web|backend|shared|qa)\/.*\.(?:tsx?|yaml)|docs\/.*\.md|\.claude\/skills\/verify-tutor\/features\/.*\.md)$/;

export const loadWorld = (root = ROOT): World => {
  const out = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
  const paths = out.split('\n').filter((p) => WANTED.test(p) && existsSync(join(root, p)));
  return buildWorld(Object.fromEntries(paths.map((p) => [p, readFileSync(join(root, p), 'utf8')])));
};
