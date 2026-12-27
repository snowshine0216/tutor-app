import { checkNonWebImports } from './nonweb';
import { isTest } from '../checks/types';
import { classify, large, webPath, type Change, type Classification } from './level';
import { parsePolicy, POLICY_PATH, type Policy } from './policy';
import { byPath, changedPaths, gitText, untracked, workingText } from './git-diff';
import { FEATURE_MAP, readRecipes } from './recipes';
import { reach, type Reach } from './reach';

type Options = { base?: string; candidate?: string; working?: boolean; full?: boolean };
export type GitBlast = Classification & { base?: string; candidate: string; paths: string[] };
const empty: Reach = { pages: [], journeys: [] };
const blob = (root: string, sha: string, path: string) => byPath(root, sha, p => p === path)[path];

const webSource = (path: string) => path.startsWith('web/src/') && !isTest(path);
const webTree = (root: string, candidate: string, working: boolean) => {
  const files = byPath(root, candidate, webSource);
  if (!working) return files;
  const paths = [...new Set([...Object.keys(files), ...untracked(root).filter(webSource)])];
  return Object.fromEntries(paths.flatMap(path => {
    const text = workingText(root, path);
    return text === undefined ? [] : [[path, text]];
  }));
};

const changesWithText = (root: string, base: string, tip: string, working: boolean, changes: Change[]) => {
  const code = new Set(changes.map(c => c.path).filter(p => /\.(?:[cm]?[jt]sx?|module\.css)$/.test(p)));
  if (!code.size) return changes;
  const before = byPath(root, base, p => code.has(p));
  const after = working ? {} : byPath(root, tip, p => code.has(p));
  return changes.map(change => code.has(change.path) && !change.special ? {
    ...change, before: before[change.path], after: working ? workingText(root, change.path) : after[change.path],
  } : change);
};

const webReach = (root: string, snapshot: Snapshot, policy: Policy, changes: Change[]): Reach => {
  const paths = changes.filter(c => webPath(policy, c.path)).map(c => c.path);
  if (!paths.length) return empty;
  const recipes = readRecipes(blob(root, snapshot.base, FEATURE_MAP) ?? '');
  const old = webTree(root, snapshot.base, false);
  const next = webTree(root, snapshot.candidate, snapshot.working);
  const externals = ['@tutor/shared', ...policy.externals];
  const before = paths.filter(p => Object.hasOwn(old, p));
  const after = paths.filter(p => Object.hasOwn(next, p));
  if (paths.some(p => !before.includes(p) && !after.includes(p))) throw new Error('unreadable changed web path');
  const a = before.length ? reach(old, before, recipes, externals) : empty;
  const b = after.length ? reach(next, after, recipes, externals) : empty;
  if ('error' in a) return a;
  if ('error' in b) return b;
  return { pages: [...new Set([...a.pages, ...b.pages])], journeys: [...new Set([...a.journeys, ...b.journeys])] };
};

type Snapshot = { base: string; candidate: string; working: boolean };
const evaluate = (root: string, snapshot: Snapshot): GitBlast => {
  const { base, candidate, working } = snapshot;
  const diffs = changedPaths(root, base, candidate, working);
  const binding = { base, candidate, paths: diffs.map(c => c.path) };
  const bytes = blob(root, base, POLICY_PATH);
  if (bytes === undefined) return { ...binding, ...large('blast policy missing from the comparison base') };
  const policy = parsePolicy(bytes);
  const ordinary = classify(diffs, policy, empty);
  if (ordinary.level === 'Large') return { ...binding, ...ordinary };
  const changes = changesWithText(root, base, candidate, working, diffs);
  checkNonWebImports(root, base, candidate, working, changes);
  return { ...binding, ...classify(changes, policy, webReach(root, snapshot, policy, changes)) };
};

export const classifyGit = (root: string, options: Options = {}): GitBlast => {
  const candidate = gitText(root, 'rev-parse', '--verify', '--end-of-options', (options.candidate ?? 'HEAD') + '^{commit}').trim();
  const fail = (reason: string) => ({ ...large(reason), candidate, paths: [] });
  try {
    const base = gitText(root, 'merge-base', '--all', candidate, options.base ?? 'origin/main').trim();
    const branch = options.candidate ? '' : gitText(root, 'branch', '--show-current').trim();
    const result = evaluate(root, { base, candidate, working: options.working ?? false });
    const full = options.full || branch === 'main';
    return full ? { ...result, level: 'Large', reasons: [...result.reasons, options.full ? 'full verification requested' : 'main always runs full verification'] } : result;
  } catch (error) {
    return fail('cannot establish blast radius: ' + (error instanceof Error ? error.message.trim().split('\n').at(-1) : String(error)));
  }
};
