// Strict check for tasks/acceptance.yaml: only additive new task entries are Medium; everything else stays Large.
import { parseDocument } from 'yaml';
import { acceptedFor, REGISTRY } from '../acceptance';
import type { Change, Finding } from './level';

const TASK_ID = /^T\d+[a-z]?$/;
const isMapping = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const parseYaml = (text: string): Record<string, unknown> | undefined => {
  const doc = parseDocument(text, { uniqueKeys: true });
  if (doc.errors.length || doc.warnings.length) return undefined;
  const value = doc.toJS();
  return isMapping(value) ? value : undefined;
};

const onlyAddsLines = (before: string, after: string): boolean => {
  const old = before.split('\n');
  const next = after.split('\n');
  const matched = next.reduce((i, line) => (i < old.length && line === old[i] ? i + 1 : i), 0);
  return matched === old.length;
};

const validNewTask = (after: string, key: string): boolean => {
  if (!TASK_ID.test(key)) return false;
  try { acceptedFor(after, key); return true; } catch { return false; }
};

const addedOnly = (before: string, after: string, removed?: number): boolean => {
  if ((removed !== undefined && removed > 0) || !onlyAddsLines(before, after)) return false;
  const old = parseYaml(before);
  const next = parseYaml(after);
  if (!old || !next) return false;
  const unchanged = Object.keys(old).every(k => Object.hasOwn(next, k) && JSON.stringify(old[k]) === JSON.stringify(next[k]));
  const added = Object.keys(next).filter(k => !Object.hasOwn(old, k));
  return unchanged && added.length > 0 && added.every(k => validNewTask(after, k));
};

export const isAcceptance = (path: string) => path === REGISTRY;
export const acceptanceFindings = ({ before, after, removed, deleted }: Change): Finding[] =>
  !deleted && before !== undefined && after !== undefined && addedOnly(before, after, removed)
    ? [{ level: 'Medium', reason: 'acceptance registry only adds new task entries' }]
    : [{ level: 'Large', reason: 'acceptance registry edit is not solely an addition of new tasks' }];
