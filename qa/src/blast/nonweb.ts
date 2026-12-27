import { isBuiltin } from 'node:module';
import { readRepoFiles } from '../checks/repo-files';
import { byPath, gitText } from './git-diff';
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

const productCode = (path: string) => /^(backend|shared)\/src\/.*\.[cm]?[jt]sx?$/.test(path);
const sourceFiles = (root: string, candidate: string, working: boolean) => working ? readRepoFiles(root, productCode)
  : Object.entries(byPath(root, candidate, productCode)).map(([path, text]) => ({ path, text }));

export const checkNonWebImports = (root: string, base: string, candidate: string, working: boolean, changes: readonly Change[]) => {
  const code = changes.filter(c => productCode(c.path));
  if (!code.length) return;
  const files = working ? gitText(root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard')
    : gitText(root, 'ls-tree', '-rz', '--name-only', candidate);
  const deleted = new Set(changes.filter(c => c.before !== undefined && c.after === undefined).map(c => c.path));
  const paths = new Set(files.split('\0').filter(p => p && !deleted.has(p)));
  const packages = byPath(root, base, p => ['package.json', 'shared/package.json', 'backend/package.json'].includes(p));
  const global = dependencies(packages, 'package.json');
  const sources = code.some(c => deleted.has(c.path)) ? sourceFiles(root, candidate, working)
    : code.flatMap(c => c.after === undefined ? [] : [{ path: c.path, text: c.after }]);
  for (const { path, text } of sources) {
    const external = [...global, ...dependencies(packages, packageName(path))];
    const bad = imports(path, text).find(spec => unresolved(path, spec, external, paths));
    if (bad) throw new Error(path + ': unresolved import ' + bad);
  }
};
