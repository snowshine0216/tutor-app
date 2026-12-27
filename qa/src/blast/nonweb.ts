import { isBuiltin } from 'node:module';
import { byPath, gitText, untracked } from './git-diff';
import { imports, relativeModule } from './imports';
import type { Change } from './level';

const packageName = (file: string) => file.split('/')[0] + '/package.json';
const dependencies = (packages: Record<string, string>, file: string) => {
  const manifest = JSON.parse(packages[file] ?? '{}');
  return [...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.devDependencies ?? {})];
};

const unresolved = (from: string, spec: string, external: readonly string[], files: ReadonlySet<string>) => {
  if (spec.startsWith('.')) return !relativeModule(from, spec, path => files.has(path));
  if (spec === '@tutor/shared') return !files.has('shared/src/index.ts');
  return !isBuiltin(spec) && !external.includes(spec);
};

export const checkNonWebImports = (root: string, base: string, candidate: string, working: boolean, changes: readonly Change[]) => {
  const code = changes.filter(c => /^(backend|shared)\/src\/.*\.[cm]?[jt]sx?$/.test(c.path) && c.after !== undefined);
  if (!code.length) return;
  const tracked = gitText(root, 'ls-tree', '-rz', '--name-only', candidate).split('\0').filter(Boolean);
  const deleted = new Set(changes.filter(c => /\.[cm]?[jt]sx?$/.test(c.path) && c.before !== undefined && c.after === undefined).map(c => c.path));
  const paths = new Set([...tracked.filter(p => !deleted.has(p)), ...(working ? untracked(root) : [])]);
  const packages = byPath(root, base, p => ['package.json', 'shared/package.json', 'backend/package.json'].includes(p));
  const global = dependencies(packages, 'package.json');
  for (const { path, after } of code) {
    const external = [...global, ...dependencies(packages, packageName(path))];
    const bad = imports(path, after!).find(spec => unresolved(path, spec, external, paths));
    if (bad) throw new Error(path + ': unresolved import ' + bad);
  }
};
