// Compare (spec section 3): what the reviewed base guarded must still be guarded, or carry a reviewed change entry.
import type { SourceFile } from '../checks/types';
import { CHANGES_PATH, readChangeList } from './change-list';
import { judgeEntries } from './entries';
import { extract, isDuplicateKey } from './extract';
import type { Extraction, Guard } from './types';

export type Comparison = { problems: string[]; notes: string[] };
/** The text of qa/src/guards/changes.ts on each side; undefined when that side has no such file. */
export type ChangeTexts = { base?: string; candidate?: string };
/**
 * One thing the base promised, named by the key a change entry excuses. Base guards are one source; G3 builds the same
 * shape from the legacy ledger when the base has no guards.
 */
export type Obligation = { key: string; judge: (candidate: ReadonlyMap<string, Guard>) => Comparison };

const comparison = (problems: string[] = [], notes: string[] = []): Comparison => ({ problems, notes });
const all = (parts: readonly Comparison[]): Comparison =>
  comparison(parts.flatMap((p) => p.problems), parts.flatMap((p) => p.notes));

const identity = (g: Guard): [string, string][] => [
  ['file', g.file], ['describe path', JSON.stringify(g.describe)], ['title', g.title], ['cases', JSON.stringify([...g.cases ?? []].sort())],
];

const count = (list: readonly string[], value: string) => list.filter((x) => x === value).length;

const bodyChange = (was: Guard, now: Guard, at: string): Comparison => {
  const lost = was.assertions.filter((a, i) => count(was.assertions.slice(0, i + 1), a) > count(now.assertions, a));
  if (was.assertions.length && lost.length === was.assertions.length) {
    return comparison([`${at}none of its base assertions remain (the body was replaced)`]);
  }
  return comparison([], lost.map((a) => `${at}lost base assertion: ${a}`));
};

// Anything else that changed the callback, so a weakening that keeps every statement is still reviewed.
const rewritten = (was: Guard, now: Guard, at: string, said: Comparison): Comparison => {
  const silent = !said.problems.length && !said.notes.length;
  return comparison([], silent && was.body !== now.body ? [`${at}body changed`] : []);
};

// Changes outside the callback that decide what it checks: always shown, never a failure by themselves.
const leaned = (was: Guard, now: Guard, at: string): Comparison => comparison([], [
  ...(was.helpers === now.helpers ? [] : [`${at}a helper it calls changed`]),
  ...(was.rows === now.rows ? [] : [`${at}its table rows changed`]),
]);

const judgeGuard = (was: Guard, candidate: ReadonlyMap<string, Guard>): Comparison => {
  const at = `${was.key} (${was.file}): `;
  const now = candidate.get(was.key);
  if (!now) return comparison([`${at}removed without a reviewed change`]);
  const after = new Map(identity(now));
  const changed = identity(was).filter(([name, value]) => after.get(name) !== value).map(([name]) => name);
  const moved = changed.length ? [`${at}changed ${changed.join(', ')} without a reviewed change`] : [];
  const said = all([comparison(moved), bodyChange(was, now, at)]);
  return all([said, rewritten(was, now, at, said), leaned(was, now, at)]);
};

const guardObligations = (base: readonly Guard[]): Obligation[] =>
  base.map((g) => ({ key: g.key, judge: (candidate) => judgeGuard(g, candidate) }));

const judge = (obligations: readonly Obligation[], candidate: readonly Guard[], texts: ChangeTexts) => {
  const declared = new Map(candidate.map((g) => [g.key, g]));
  const [was, now] = [readChangeList(texts.base), readChangeList(texts.candidate)];
  const owed = new Set(obligations.map((o) => o.key));
  const entries = judgeEntries({ base: was.changes, candidate: now.changes }, owed, declared);
  const result = all([
    comparison([...was.problems.map((p) => `base ${p}`), ...now.problems]), comparison(entries.problems, entries.notes),
    ...obligations.filter((o) => !entries.excused.has(o.key)).map((o) => o.judge(declared)),
  ]);
  return { result, excused: entries.excused };
};

/** `candidate` is the extracted guards of the candidate tree; `texts` are both copies of changes.ts. */
export const judgeObligations = (obligations: readonly Obligation[], candidate: readonly Guard[], texts: ChangeTexts): Comparison =>
  judge(obligations, candidate, texts).result;

export const changesText = (files: readonly SourceFile[]) => files.find((f) => f.path === CHANGES_PATH)?.text;

/** `base` must hold every code file of the base tree, so that a deleted file's guards are still owed. */
export const compare = (base: readonly SourceFile[], candidate: readonly SourceFile[]): Comparison & { candidate: Extraction } => {
  const [was, now] = [extract(base), extract(candidate)];
  const texts = { base: changesText(base), candidate: changesText(candidate) };
  const { result, excused } = judge(guardObligations(was.guards), now.guards, texts);
  const broken = new Set(now.problems.map((p) => p.key));
  const unread = was.problems
    .filter((p) => !(isDuplicateKey(p) && p.key && excused.has(p.key) && !broken.has(p.key)))
    .map((p) => `base ${p.path}:${p.line}: ${p.message}`);
  return { ...all([comparison(unread), result]), candidate: now };
};
