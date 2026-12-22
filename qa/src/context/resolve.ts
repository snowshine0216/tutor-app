// Pure resolver: target paths (+ hints) in, a deterministic brief out. Unknown scope is a stated gap.
import { BINDINGS, CHECKS } from './declarations';
import { buildGraph, type Graph } from './imports';
import type { Binding, Brief, Candidate, Cited, Control, Input, TargetContext, World } from './types';

const CAP = 8;
const isTest = (p: string) => /\.test\.tsx?$/.test(p);
const bindingOf = (path: string): Binding | undefined => BINDINGS.find((b) => b.paths.includes(path));
const clean = (p: string) => p.replace(/^\.\//, '');

const cite = (world: World, id: string, source: string): Cited[] => {
  const s = world.subFeatures[id];
  return s ? [{ id, guide: s.guide, journey: s.journey, source }] : [];
};

// Nearest bound importers, breadth first: a file used only by a bound feature belongs to that feature.
const inheritedFrom = (graph: Graph, path: string): { binding: Binding; via: string } | undefined => {
  const seen = new Set([path]);
  const walk = (level: string[]): { binding: Binding; via: string } | undefined => {
    const hit = level.map((p) => ({ binding: bindingOf(p), via: p })).find((h) => h.binding);
    if (hit?.binding) return { binding: hit.binding, via: hit.via };
    const next = [...new Set(level.flatMap(graph.callers))].filter((p) => !seen.has(p));
    next.forEach((p) => seen.add(p));
    return next.length ? walk(next) : undefined;
  };
  return walk(graph.callers(path));
};

const journeyControl = (world: World, id: string): Control[] => {
  const s = world.subFeatures[id];
  return s ? [{ path: s.spec, kind: 'journey', why: `drives ${id}` }] : [];
};

const controlsFor = (world: World, graph: Graph, path: string, callers: string[], b?: Binding, subs: Cited[] = []): Control[] => {
  const declared = (b?.controls ?? []).map((p): Control => ({ path: p, kind: p.endsWith('.spec.ts') ? 'journey' : 'unit', why: 'declared control' }));
  const journeys = subs.flatMap((s) => journeyControl(world, s.id));
  const derived = [path, ...callers].flatMap(graph.callers).filter(isTest).map((p): Control => ({ path: p, kind: 'unit', why: 'imports the target or a caller' }));
  const all = [...declared, ...journeys, ...derived];
  return all.filter((c, i) => all.findIndex((o) => o.path === c.path) === i).slice(0, CAP);
};

const commandOf = (c: Control): string => {
  if (c.kind === 'journey') return 'npm run verify:e2e -- ' + c.path.split('/').pop()!.replace('.spec.ts', '');
  const [ws, ...rest] = c.path.split('/');
  return `npm test -w ${ws} -- ${rest.join('/').replace(/^e2e\//, 'e2e/')}`;
};

const numberOf = (id: string) => Number(id.slice(1));

// The corrections the binding names, then those guarded in the target or one of its controls; one guard of each.
const correctionsFor = (world: World, path: string, controls: Control[], b?: Binding) => {
  const names = new Set([path, ...controls.map((c) => c.path)]);
  const bound = new Set(b?.corrections ?? []);
  const found = world.correctionsFor(names, bound);
  const all = [...found.filter((g) => names.has(g.file)), ...found];
  const ids = [...new Set(all.map((g) => g.id))]
    .sort((x, y) => Number(bound.has(y)) - Number(bound.has(x)) || numberOf(x) - numberOf(y));
  return ids.slice(0, 6).map((id) => {
    const { file, line, key } = all.find((g) => g.id === id)!;
    return { id, cite: `${file}:${line} ${key}` };
  });
};

const resolveTarget = (raw: string, world: World, graph: Graph): TargetContext => {
  const path = clean(raw);
  const direct = bindingOf(path);
  const checks = CHECKS.filter((c) => c.paths.includes(path) || direct?.checks.includes(c.id));
  const inherited = direct || checks.length ? undefined : inheritedFrom(graph, path);
  const b = direct ?? inherited?.binding;
  const source = inherited ? `inherited from ${inherited.via}` : 'declared binding';
  const subFeatures = (b?.subFeatures ?? []).flatMap((id) => cite(world, id, source));
  const callers = graph.callers(path).filter((p) => !isTest(p));
  const controls = controlsFor(world, graph, path, callers, b, subFeatures);
  const status = !b && !checks.length ? 'unmapped' : inherited ? 'inherited' : 'declared';
  const gaps = status === 'unmapped' ? [`unmapped → full suite: ${path} has no feature binding (run npm run verify)`]
    : subFeatures.length ? [] : [`no journey bound to ${path}: only declared checks apply`];
  const commands = [...controls.map(commandOf), 'npm run typecheck'];
  return { path, status, subFeatures, checks, callers: callers.slice(0, CAP), corrections: correctionsFor(world, path, controls, b),
    criteria: [...(b?.criteria ?? [])], controls, commands, gaps };
};

const declaredIds = new Set(BINDINGS.flatMap((b) => b.subFeatures));

const candidatesFor = (hints: readonly string[], world: World): Candidate[] => {
  const subs = Object.values(world.subFeatures);
  const exact = subs.filter((s) => hints.includes(s.id));
  if (exact.length) return exact.map((s) => ({ id: s.id, guide: s.guide, line: s.line }));
  const hit = (s: { id: string; line: string }) => hints.filter((h) => s.id.includes(h.toLowerCase()) || s.line.toLowerCase().includes(h.toLowerCase())).length;
  const ranked = subs.map((s) => ({ s, n: hit(s) })).filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n || Number(declaredIds.has(b.s.id)) - Number(declaredIds.has(a.s.id)) || a.s.id.localeCompare(b.s.id));
  return ranked.slice(0, 5).map((r) => ({ id: r.s.id, guide: r.s.guide, line: r.s.line }));
};

export const resolveContext = (input: Input, world: World): Brief => {
  const graph = buildGraph(world.files);
  const targets = [...new Set(input.targets.map(clean))].sort().map((t) => resolveTarget(t, world, graph));
  const candidates = input.hints?.length ? candidatesFor(input.hints, world) : [];
  const hintGap = input.hints?.length && !candidates.length ? ['no sub-feature matches the hint: full suite until a target is known'] : [];
  const gaps = [...world.declarationProblems, ...hintGap, ...targets.flatMap((t) => t.gaps)];
  return { targets, candidates, gaps, fullSuite: targets.some((t) => t.status === 'unmapped') || hintGap.length > 0 };
};
