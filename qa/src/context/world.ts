// Pure construction of the resolver's view of the repository from file text.
import { parse } from 'yaml';
import { extract } from '../guards/extract';
import { BINDINGS, CHECKS } from './declarations';
import type { Correction, SubFeature, World } from './types';

type Journey = { id: string; subFeatures: string[]; guide: string; spec: string };

export const MAP_YAML = 'qa/feature-map.yaml';

const lineOf = (guide: string, id: string) =>
  (guide.split('\n').find((l) => l.startsWith('- `' + id + '`')) ?? '').replace(/^- `[^`]+`\s*/, '');

export const subFeatureIndex = (files: Readonly<Record<string, string>>): Record<string, SubFeature> => {
  const journeys = (parse(files[MAP_YAML] ?? 'journeys: []') as { journeys: Journey[] }).journeys;
  return Object.fromEntries(journeys.flatMap((j) => j.subFeatures.map((id) =>
    [id, { id, journey: j.id, guide: j.guide, spec: j.spec, line: lineOf(files[j.guide] ?? '', id) }])));
};

// The pre-write hook builds a world on each edit, so a brief parses only the files that can answer it.
const guardReader = (files: Readonly<Record<string, string>>): World['correctionsFor'] => {
  const sources = Object.entries(files).map(([path, text]) => ({ path, text }));
  return (paths, ids) => {
    const mentions = (text: string) => [...ids].some((id) => text.includes(`${id}.`));
    return extract(sources.filter((f) => paths.has(f.path) || mentions(f.text))).guards
      .filter((g) => paths.has(g.file) || ids.has(g.correction))
      .map((g) => ({ id: g.correction, key: g.key, file: g.file, line: g.line }));
  };
};

const problems = (files: Readonly<Record<string, string>>, subs: Record<string, SubFeature>, rows: readonly Correction[]): string[] => {
  const missing = (kind: string, ok: (v: string) => boolean, vs: readonly string[]) =>
    vs.filter((v) => !ok(v)).map((v) => `declared ${kind} not found: ${v}`);
  const exists = (p: string) => p in files;
  return [
    ...BINDINGS.flatMap((b) => [
      ...missing('path', exists, [...b.paths, ...b.controls, ...b.criteria.map((c) => c.spec)]),
      ...missing('sub-feature', (id) => id in subs, b.subFeatures),
      ...missing('correction', (id) => rows.some((r) => r.id === id), b.corrections),
      ...missing('check', (id) => CHECKS.some((c) => c.id === id), b.checks),
    ]),
    ...CHECKS.flatMap((c) => missing('path', exists, c.paths)),
  ];
};

export const buildWorld = (files: Readonly<Record<string, string>>): World => {
  const subFeatures = subFeatureIndex(files);
  const correctionsFor = guardReader(files);
  const bound = correctionsFor(new Set(), new Set(BINDINGS.flatMap((b) => b.corrections)));
  return { files, subFeatures, correctionsFor, declarationProblems: problems(files, subFeatures, bound) };
};
