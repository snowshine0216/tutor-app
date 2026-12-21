// Pure construction of the resolver's view of the repository from file text.
import { parse } from 'yaml';
import { BINDINGS, CHECKS } from './declarations';
import type { Correction, SubFeature, World } from './types';

type Journey = { id: string; subFeatures: string[]; guide: string; spec: string };

export const MAP_YAML = 'qa/feature-map.yaml';
export const CORRECTIONS = 'docs/qa/corrections.md';

const lineOf = (guide: string, id: string) =>
  (guide.split('\n').find((l) => l.startsWith('- `' + id + '`')) ?? '').replace(/^- `[^`]+`\s*/, '');

export const subFeatureIndex = (files: Readonly<Record<string, string>>): Record<string, SubFeature> => {
  const journeys = (parse(files[MAP_YAML] ?? 'journeys: []') as { journeys: Journey[] }).journeys;
  return Object.fromEntries(journeys.flatMap((j) => j.subFeatures.map((id) =>
    [id, { id, journey: j.id, guide: j.guide, spec: j.spec, line: lineOf(files[j.guide] ?? '', id) }])));
};

export const correctionRows = (text: string): Correction[] =>
  text.split('\n').flatMap((line) => {
    const id = /^\| (R\d+) \|/.exec(line)?.[1];
    return id ? [{ id, line }] : [];
  });

const problems = (files: Readonly<Record<string, string>>, subs: Record<string, SubFeature>, rows: Correction[]): string[] => {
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
  const corrections = correctionRows(files[CORRECTIONS] ?? '');
  return { files, subFeatures, corrections, declarationProblems: problems(files, subFeatures, corrections) };
};
