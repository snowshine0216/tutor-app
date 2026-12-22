// Which keys the change list excuses (spec D8). Only a NEW entry, one whose content the base does not already hold,
// excuses anything. Entries in the base are spent: they must stay as written, and they retire the keys they gave up.
import type { Change } from './changes';
import type { Guard } from './types';

export type Lists = { base: readonly Change[]; candidate: readonly Change[] };
export type Judged = { excused: ReadonlySet<string>; problems: string[]; notes: string[] };
type Declared = ReadonlyMap<string, Guard>;

const content = (c: Change) => JSON.stringify([c.from, c.to, c.reason, c.decision]);
const retires = (c: Change) => c.to !== c.from;

const newProblem = (c: Change, inBase: boolean, candidate: Declared): string | null => {
  if (!c.reason.trim() || !c.decision.trim()) return `${c.from}: change entry needs a reason and a decision`;
  if (!inBase) return null;
  if (c.to === null) return candidate.has(c.from) ? `${c.from}: change entry says removed, but the key is still declared` : null;
  if (!candidate.has(c.to)) return `${c.from}: change entry names ${c.to}, which no guard declares`;
  return retires(c) && candidate.has(c.from) ? `${c.from}: change entry renames it to ${c.to}, but the key is still declared` : null;
};

// Entries of the base: still there as written, and their retired keys not declared again.
const spentProblems = (lists: Lists, candidate: Declared): string[] => {
  const kept = new Set(lists.candidate.map(content));
  const touched = lists.base.filter((c) => !kept.has(content(c)));
  const reused = lists.base.filter((c) => retires(c) && candidate.has(c.from));
  return [...new Set([
    ...touched.map((c) => `${c.from}: a change entry in the base was removed or edited`),
    ...reused.map((c) => `${c.from}: retired in the base, a key is never reused`),
  ])];
};

export const judgeEntries = (lists: Lists, owed: ReadonlySet<string>, candidate: Declared): Judged => {
  const spent = new Set(lists.base.map(content));
  const fresh = lists.candidate.filter((c) => !spent.has(content(c)));
  const repeated = new Set(fresh.map((c) => c.from).filter((from, i, list) => list.indexOf(from) !== i));
  const read = fresh.map((c) => ({ from: c.from, problem: newProblem(c, owed.has(c.from), candidate) }));
  return {
    excused: new Set(read.filter((r) => !r.problem && !repeated.has(r.from)).map((r) => r.from)),
    problems: [
      ...[...repeated].map((from) => `${from}: more than one change entry`),
      ...read.flatMap((r) => (r.problem ? [r.problem] : [])),
      ...spentProblems(lists, candidate),
    ],
    notes: fresh.filter((c) => !owed.has(c.from)).map((c) => `${c.from}: change entry for a key the base does not have`),
  };
};
