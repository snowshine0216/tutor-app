import { checkNonWebImports } from './nonweb';
import { REGISTRY } from '../acceptance';
import { DEFAULT_BASE_REF } from '../parent-review';
import { readRepoFiles } from '../checks/repo-files';
import { classify, large, webPath, type Change, type Classification } from './level';
import { parsePolicy, POLICY_PATH, type Policy } from './policy';
import { byPath, changedPaths, gitText, workingText } from './git-diff';
import { FEATURE_MAP, readRecipes } from './recipes';
import { checkWebImports, reach, webSource, type Reach } from './reach';

type Options = { base?: string; candidate?: string; working?: boolean; full?: boolean };
export type GitBlast = Classification & { base?: string; candidate: string; paths: string[]; deletedPaths?: string[]; full?: boolean };
const empty: Reach = { pages: [], journeys: [] };
const blob = (root: string, sha: string, path: string) => byPath(root, sha, p => p === path)[path];

const webFile = (path: string) => path.startsWith('web/src/') && !/(?:^|\/)\.env[^/]*$/.test(path);
const webTree = (root: string, candidate: string, working: boolean) =>
  working ? Object.fromEntries(readRepoFiles(root, webFile).map(f => [f.path, f.text])) : byPath(root, candidate, webFile);

const changesWithText = (root: string, base: string, tip: string, working: boolean, changes: Change[]) => {
  const code = new Set(changes.map(c => c.path).filter(p => /\.(?:[cm]?[jt]sx?|module\.css)$/.test(p) || p === REGISTRY));
  if (!code.size) return changes;
  const before = byPath(root, base, p => code.has(p));
  const after = working ? {} : byPath(root, tip, p => code.has(p));
  return changes.map(change => code.has(change.path) && !change.special ? {
    ...change, before: before[change.path], after: working ? workingText(root, change.path) : after[change.path],
  } : change);
};

const compareReach = (old: Record<string, string>, next: Record<string, string>, paths: string[], recipes: ReturnType<typeof readRecipes>, externals: string[]): Reach => {
  const before = paths.filter(p => Object.hasOwn(old, p));
  const after = paths.filter(p => Object.hasOwn(next, p));
  if (paths.some(p => !before.includes(p) && !after.includes(p))) throw new Error('unreadable changed web path');
  const a = reach(old, before, recipes, externals);
  const b = reach(next, after, recipes, externals);
  if ('error' in a) return a;
  if ('error' in b) return b;
  return { pages: [...new Set([...a.pages, ...b.pages])], journeys: [...new Set([...a.journeys, ...b.journeys])] };
};

type Snapshot = { base: string; candidate: string; working: boolean };
const webReach = (root: string, snapshot: Snapshot, policy: Policy, changes: Change[]): Reach => {
  const sources = changes.map(c => c.path).filter(webSource);
  if (!sources.length) return empty;
  const next = webTree(root, snapshot.candidate, snapshot.working);
  const externals = ['@tutor/shared', ...policy.externals];
  checkWebImports(next, sources.filter(p => Object.hasOwn(next, p)), externals);
  const paths = sources.filter(p => webPath(policy, p));
  if (!paths.length) return empty;
  const recipes = readRecipes(blob(root, snapshot.base, FEATURE_MAP) ?? '');
  return compareReach(webTree(root, snapshot.base, false), next, paths, recipes, externals);
};

const evaluate = (root: string, snapshot: Snapshot): GitBlast => {
  const { base, candidate, working } = snapshot;
  const diffs = changedPaths(root, base, candidate, working);
  const binding = { base, candidate, paths: diffs.map(c => c.path), deletedPaths: diffs.filter(c => c.deleted).map(c => c.path) };
  const bytes = blob(root, base, POLICY_PATH);
  if (bytes === undefined) return { ...binding, ...large('blast policy missing from the comparison base'), full: true };
  const policy = parsePolicy(bytes);
  const ordinary = classify(diffs, policy, empty);
  if (ordinary.level === 'Large' && ordinary.reasons.some(r => !r.startsWith(REGISTRY + ': '))) return { ...binding, ...ordinary };
  const changes = changesWithText(root, base, candidate, working, diffs);
  checkNonWebImports(root, base, candidate, working, changes);
  const reached = webReach(root, snapshot, policy, changes);
  return { ...binding, ...classify(changes, policy, reached), ...('error' in reached ? { full: true } : {}) };
};

export const classifyGit = (root: string, options: Options = {}): GitBlast => {
  const candidate = gitText(root, 'rev-parse', '--verify', '--end-of-options', (options.candidate ?? 'HEAD') + '^{commit}').trim();
  const fail = (reason: string) => ({ ...large(reason), candidate, paths: [], full: true });
  try {
    const base = gitText(root, 'merge-base', '--all', candidate, options.base ?? DEFAULT_BASE_REF).trim();
    const branch = options.candidate ? '' : gitText(root, 'branch', '--show-current').trim();
    const result = evaluate(root, { base, candidate, working: options.working ?? false });
    const full = options.full || branch === 'main';
    return full ? { ...result, level: 'Large', full: true, reasons: [...result.reasons, options.full ? 'full verification requested' : 'main always runs full verification'] } : result;
  } catch (error) {
    return fail('cannot establish blast radius: ' + (error instanceof Error ? error.message.trim().split('\n').at(-1) : String(error)));
  }
};
