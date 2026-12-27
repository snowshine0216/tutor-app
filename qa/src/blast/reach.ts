import { imports, relativeModule } from './imports';
import { pagesOf, ROUTER } from './routes';

export type Reach = { pages: string[]; journeys: string[] } | { error: string };
export type RouteRecipe = { id: string; routes: string[] };

const targetOf = (spec: string, from: string, files: Readonly<Record<string, string>>, externals: readonly string[]) => {
  if (externals.includes(spec)) return [];
  const target = spec.startsWith('.') ? relativeModule(from, spec, path => Object.hasOwn(files, path)) : undefined;
  if (!target || !target.startsWith('web/src/')) throw new Error(from + ': unresolved import ' + spec);
  return [target];
};

const graphOf = (files: Readonly<Record<string, string>>, externals: readonly string[]) =>
  new Map(Object.entries(files).filter(([path]) => /\.[jt]sx?$/.test(path)).map(([path, text]) =>
    [path, imports(path, text, true).flatMap(spec => targetOf(spec, path, files, externals))]));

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
