// Pure: split a `git diff --cached -U0` into added and removed lines, each with the file it belongs to.
export type DiffLine = { path: string; text: string };
type State = { path: string; header: boolean; added: DiffLine[]; removed: DiffLine[] };

// "--- " and "+++ " are file headers only between "diff --git" and the first "@@"; inside a hunk they are content.
const step = (acc: State, l: string): State => {
  if (l.startsWith('diff --git ')) return { ...acc, header: true };
  if (l.startsWith('@@')) return { ...acc, header: false };
  if (acc.header && l.startsWith('--- ')) return { ...acc, path: l.replace(/^--- (a\/)?/, '') };
  if (acc.header && l.startsWith('+++ ')) return l === '+++ /dev/null' ? acc : { ...acc, path: l.replace(/^\+\+\+ (b\/)?/, '') };
  if (acc.header) return acc;
  if (l.startsWith('+')) return { ...acc, added: [...acc.added, { path: acc.path, text: l.slice(1) }] };
  if (l.startsWith('-')) return { ...acc, removed: [...acc.removed, { path: acc.path, text: l.slice(1) }] };
  return acc;
};

export const diffLines = (diff: string): { added: DiffLine[]; removed: DiffLine[] } => {
  const { added, removed } = diff.split('\n').reduce(step, { path: '', header: true, added: [], removed: [] });
  return { added, removed };
};
