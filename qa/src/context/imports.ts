// Static import graph over source text. Candidate code is parsed as data, never executed.
export type Graph = { callers: (path: string) => string[] };

const SPEC = /(?:^|[\n;])\s*(?:import|export)\s+(?:type\s+)?(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
const EXT = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];
const PACKAGES: Record<string, string> = { '@tutor/shared': 'shared/src/index.ts' };

export const importsOf = (text: string): string[] =>
  [...text.matchAll(SPEC)].map((m) => m[1] ?? m[2]);

const join = (dir: string, spec: string): string =>
  spec.split('/').reduce<string[]>((acc, part) => {
    if (part === '..') return acc.slice(0, -1);
    return part === '.' ? acc : [...acc, part];
  }, dir ? dir.split('/') : []).join('/');

const dirOf = (path: string) => path.split('/').slice(0, -1).join('/');

export const resolveSpec = (from: string, spec: string, known: ReadonlySet<string>): string | undefined => {
  if (PACKAGES[spec]) return known.has(PACKAGES[spec]) ? PACKAGES[spec] : undefined;
  if (!spec.startsWith('.')) return undefined;
  const base = join(dirOf(from), spec.replace(/\.js$/, ''));
  return EXT.map((e) => base + e).find((p) => known.has(p));
};

export const buildGraph = (files: Readonly<Record<string, string>>): Graph => {
  const known = new Set(Object.keys(files));
  const edges = Object.keys(files).filter((p) => /\.tsx?$/.test(p)).flatMap((from) =>
    importsOf(files[from]).flatMap((s) => {
      const to = resolveSpec(from, s, known);
      return to && to !== from ? [{ from, to }] : [];
    }));
  return { callers: (path) => [...new Set(edges.filter((e) => e.to === path).map((e) => e.from))].sort() };
};
