import { MUTATION_PARTS, PART_NAMES } from '../mutation-parts';
import { READING_MUTANTS } from '../mutants/reading-cases';
import { testFile, testSuffix } from '../checks/types';
import backend from '../../../backend/stryker.config.json' with { type: 'json' };
import shared from '../../../shared/stryker.config.json' with { type: 'json' };
import qa from '../../stryker.config.json' with { type: 'json' };
import type { Level } from './level';

const REST = ['reading', 'shared', 'backend'] as const;
type Rest = typeof REST[number];
const QA_PARTS = PART_NAMES.filter(name => name !== 'rest');
const ALL = [...REST, ...QA_PARTS];
export const ALL_LOCAL_MUTATION_SETS: readonly string[] = ALL;

const STRYKER_CONFIGS = [
  { name: 'shared', file: 'shared/stryker.config.json', mutate: shared.mutate },
  { name: 'backend', file: 'backend/stryker.config.json', mutate: backend.mutate },
  { name: 'qa', file: 'qa/stryker.config.json', mutate: qa.mutate },
] as const;
const CONFIG_BY_FILE = new Map<string, string>(
  STRYKER_CONFIGS.flatMap(cfg => cfg.mutate.map(file => [file, cfg.name])),
);
const exactReading = new Set(READING_MUTANTS.flatMap(([source, test]) => [source + '.ts', source.split('/')[0] + ':' + test]));
const seeded = new Set([...READING_MUTANTS.map(([source]) => source + '.ts'), ...shared.mutate, ...backend.mutate]);
const sourceFiles = { shared: shared.mutate, backend: backend.mutate };
const SAFE_ARG = /^[A-Za-z0-9._/-]+$/;
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export type LocalSelectionOptions = { full: boolean; deletedPaths?: readonly string[] };
export type MutateCommand = { cmd: string; args: string[] };

const testStem = (path: string) => path.replace(testSuffix, '');
const touchedReading = (path: string) =>
  exactReading.has(path) || (testFile(path) && !path.includes('/node_modules/') &&
    exactReading.has(path.split('/')[0] + ':' + testStem(path.split('/').at(-1)!)));

const touches = (name: string, paths: readonly string[]): boolean => {
  if (name === 'reading') return paths.some(touchedReading);
  if (name === 'backend' || name === 'shared') {
    // Each workspace's Stryker configuration runs its whole Vitest suite, including cross-module tests.
    return paths.some(p => sourceFiles[name].includes(p) || (p.startsWith(name + '/src/') && testFile(p)));
  }
  const files = MUTATION_PARTS[name][0].split(' --mutate ')[1].split(',');
  return paths.some(p => files.includes(p) || (testFile(p) && files.includes(testStem(p) + '.ts')));
};

const strykerTargetFor = (path: string): string | undefined => {
  if (CONFIG_BY_FILE.has(path)) return path;
  if (!testFile(path) || path.includes('/node_modules/')) return undefined;
  const candidate = testStem(path) + '.ts';
  return CONFIG_BY_FILE.has(candidate) ? candidate : undefined;
};

/** A source file that seeded faults test: a rule, wherever it stands. */
export const hasSeededFaults = (path: string): boolean => seeded.has(path);

/** Hosted selection (by set): unchanged by T181. Large runs all sets; Medium runs touched sets. */
export const selectedMutations = (level: Level, paths: readonly string[]): string[] =>
  level === 'Large' ? ALL : level === 'Small' ? [] : ALL.filter(name => touches(name, paths));

export const isAllMutationSets = (selected: readonly string[]): boolean =>
  selected.length === ALL.length && ALL.every((name, i) => selected[i] === name);

/** Local selection (by file): mutates only touched files (or their own stem test) at Medium and Large. */
export const selectedLocalMutations = (level: Level, paths: readonly string[], options: LocalSelectionOptions): string[] => {
  if (options.full || (level === 'Large' && paths.length === 0)) return [...ALL];
  if (level === 'Small') return [];
  const deleted = new Set(options.deletedPaths ?? []);
  const files = new Set<string>();
  for (const path of paths) {
    const target = strykerTargetFor(path);
    if (target && !deleted.has(target)) files.add(target);
  }
  const reading = paths.some(touchedReading) ? ['reading'] : [];
  return [...reading, ...[...files].sort(cmp)];
};

const setCommand = (name: string): MutateCommand => {
  if (name === 'reading') return { cmd: 'npm', args: ['run', '-s', 'mutate:reading'] };
  if (name === 'shared' || name === 'backend') {
    return { cmd: 'node_modules/.bin/stryker', args: ['run', `${name}/stryker.config.json`] };
  }
  const files = MUTATION_PARTS[name][0].split(' --mutate ')[1];
  return { cmd: 'node_modules/.bin/stryker', args: ['run', 'qa/stryker.config.json', '--mutate', files] };
};

const assertSafeTarget = (target: string): void => {
  if (!SAFE_ARG.test(target) || target.startsWith('-')) throw new Error(`Invalid mutation target: ${target}`);
  if (!ALL.includes(target) && !CONFIG_BY_FILE.has(target)) throw new Error(`Unlisted mutation target: ${target}`);
};

const groupFiles = (targets: readonly string[], covered: ReadonlySet<string>): Map<string, Set<string>> => {
  const filesByCfg = new Map<string, Set<string>>();
  for (const target of targets) {
    const cfg = CONFIG_BY_FILE.get(target);
    if (!cfg || covered.has(cfg)) continue;
    const list = filesByCfg.get(cfg) ?? new Set<string>();
    list.add(target);
    filesByCfg.set(cfg, list);
  }
  return filesByCfg;
};

/** Group validated local targets (set names and/or Stryker-listed file paths) into safe exec commands. */
export const localMutateCommands = (targets: readonly string[]): MutateCommand[] => {
  if (!targets.length) throw new Error('No mutation target given');
  targets.forEach(assertSafeTarget);
  const sets = ALL.filter(name => targets.includes(name));
  const covered = new Set(sets.filter(name => name === 'shared' || name === 'backend'));
  const filesByCfg = groupFiles(targets, covered);
  const fileCmds = STRYKER_CONFIGS.flatMap(cfg => {
    const list = filesByCfg.get(cfg.name);
    if (!list?.size) return [];
    return [{ cmd: 'node_modules/.bin/stryker', args: ['run', cfg.file, '--mutate', [...list].sort(cmp).join(',')] }];
  });
  return [...sets.map(setCommand), ...fileCmds];
};

export const commandsFor = (name: string): readonly string[] => {
  const rest = REST.indexOf(name as Rest);
  return rest >= 0 ? [MUTATION_PARTS.rest[rest]] : QA_PARTS.includes(name) ? MUTATION_PARTS[name] : [];
};

export const parcel = (part: string, selected: readonly string[]): string[] =>
  (part === 'rest' ? REST : [part]).filter(name => selected.includes(name));
