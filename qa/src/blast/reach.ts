import { withoutComments, withoutStrings } from './css';
import { imports, relativeModule } from './imports';
import { pagesOf, ROUTER } from './routes';
import { testFile } from '../checks/types';

export type Reach = { pages: string[]; journeys: string[] } | { error: string };
export type RouteRecipe = { id: string; routes: string[] };

const targetOf = (spec: string, from: string, files: Readonly<Record<string, string>>, externals: readonly string[]) => {
  if (externals.includes(spec)) return [];
  const target = spec.startsWith('.') ? relativeModule(from, spec, path => Object.hasOwn(files, path)) : undefined;
  if (!target || !target.startsWith('web/src/')) throw new Error(from + ': unresolved import ' + spec);
  return [target];
};

const composesTarget = (path: string, [, , quoted, bare]: RegExpMatchArray): string[] => {
  if (quoted !== undefined) return [quoted];
  if (bare.toLowerCase() === 'global') return [];
  throw new Error(path + ': unresolved import ' + bare);
};

const cssImports = (path: string, text: string): string[] => {
  const css = withoutComments(text);
  if (/@(?:import|value)\b/i.test(withoutStrings(css))) throw new Error(path + ': unresolved import');
  return [...css.matchAll(/\bcomposes\s*:([^;{}]*)/gi)].flatMap(([, value]) => {
    const found = [...value.matchAll(/\bfrom\s+(['"]([^'"]+)['"]|([^\s;,}]+))/gi)];
    if (/\bfrom\b/i.test(value) && !found.length) throw new Error(path + ': unresolved import');
    return found.flatMap(match => composesTarget(path, match));
  });
};

const depsOf = (path: string, text: string, files: Readonly<Record<string, string>>, externals: readonly string[]) => {
  const specs = path.endsWith('.css') ? cssImports(path, text) : imports(path, text, true);
  return specs.flatMap(spec => targetOf(spec, path, files, externals));
};

export const webSource = (path: string) => path.startsWith('web/src/') && /\.(?:[cm]?[jt]sx?|css)$/.test(path);

export const checkWebImports = (files: Readonly<Record<string, string>>, changed: readonly string[], externals: readonly string[]): void => {
  for (const path of changed) {
    const allowed = testFile(path) ? [...externals, 'vitest', 'react-dom/server'] : externals;
    depsOf(path, files[path], files, allowed);
  }
};

const graphOf = (files: Readonly<Record<string, string>>, externals: readonly string[]) =>
  new Map(Object.entries(files).filter(([path]) => webSource(path) && !testFile(path))
    .map(([path, text]) => [path, depsOf(path, text, files, externals)]));

const reachable = (root: string, graph: ReadonlyMap<string, string[]>, seen = new Set<string>()): Set<string> => {
  if (seen.has(root)) return seen;
  seen.add(root);
  for (const target of graph.get(root) ?? []) reachable(target, graph, seen);
  return seen;
};

const reachedPages = (files: Readonly<Record<string, string>>, changed: readonly string[], externals: readonly string[]) => {
  const graph = graphOf(files, externals);
  const pages = pagesOf(files);
  const mounted = new Set(pages.map(page => page.path));
  const shared = new Set(pages.filter(page => page.shared).map(page => page.path));
  const shellImports = (graph.get(ROUTER) ?? []).filter(target => !mounted.has(target) || shared.has(target));
  const shell = reachable('web/src/main.tsx', new Map([...graph, [ROUTER, shellImports]]));
  const closures = pages.map(page => ({ ...page, dependencies: reachable(page.path, graph) }));
  const canReach = (path: string) => shell.has(path) || closures.some(page => page.dependencies.has(path));
  if (changed.some(path => !canReach(path))) throw new Error('web path has no resolved page: ' + changed.filter(path => !canReach(path)).join(', '));
  return closures.filter(page => changed.some(path => shell.has(path) || page.dependencies.has(path))).map(page => page.route);
};

export const reach = (files: Readonly<Record<string, string>>, changed: readonly string[], recipes: readonly RouteRecipe[], externals: readonly string[] = ['@tutor/shared']): Reach => {
  try {
    const pages = reachedPages(files, changed, externals);
    const covered = new Set(recipes.flatMap(recipe => recipe.routes));
    if (pages.some(page => !covered.has(page))) throw new Error('page has no browser journey: ' + pages.join(', '));
    return { pages, journeys: recipes.filter(recipe => recipe.routes.some(route => pages.includes(route))).map(recipe => recipe.id) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
};
