import { MUTATION_PARTS, PART_NAMES } from '../mutation-parts';
import { READING_MUTANTS } from '../mutants/reading-cases';
import backend from '../../../backend/stryker.config.json' with { type: 'json' };
import shared from '../../../shared/stryker.config.json' with { type: 'json' };
import type { Level } from './level';

const REST = ['reading', 'shared', 'backend'] as const;
type Rest = typeof REST[number];
const QA_PARTS = PART_NAMES.filter(name => name !== 'rest');
const ALL = [...REST, ...QA_PARTS];
const exactReading = new Set(READING_MUTANTS.flatMap(([source, test]) => [source + '.ts', source.split('/')[0] + ':' + test]));
const seeded = new Set([...READING_MUTANTS.map(([source]) => source + '.ts'), ...shared.mutate, ...backend.mutate]);
const sourceFiles = { shared: shared.mutate, backend: backend.mutate };

const touchedReading = (path: string) =>
  exactReading.has(path) || (!path.includes('/node_modules/') && exactReading.has(path.split('/')[0] + ':' + path.split('/').at(-1)?.replace(/\.test\.tsx?$/, '')));

const touches = (name: string, paths: readonly string[]): boolean => {
  if (name === 'reading') return paths.some(touchedReading);
  if (name === 'backend' || name === 'shared') {
    // Each workspace's Stryker configuration runs its whole Vitest suite, including cross-module tests.
    return paths.some(p => sourceFiles[name].includes(p) || (p.startsWith(name + '/') && /\.test\.tsx?$/.test(p)));
  }
  const files = MUTATION_PARTS[name][0].split(' --mutate ')[1].split(',');
  return paths.some(p => files.includes(p) || files.includes(p.replace(/\.test\.tsx?$/, '.ts')));
};

/** A source file that seeded faults test: a rule, wherever it stands. */
export const hasSeededFaults = (path: string): boolean => seeded.has(path);

export const selectedMutations = (level: Level, paths: readonly string[]): string[] =>
  level === 'Large' ? ALL : level === 'Small' ? [] : ALL.filter(name => touches(name, paths));

export const commandsFor = (name: string): readonly string[] => {
  const rest = REST.indexOf(name as Rest);
  return rest >= 0 ? [MUTATION_PARTS.rest[rest]] : QA_PARTS.includes(name) ? MUTATION_PARTS[name] : [];
};

export const parcel = (part: string, selected: readonly string[]): string[] =>
  (part === 'rest' ? REST : [part]).filter(name => selected.includes(name));
