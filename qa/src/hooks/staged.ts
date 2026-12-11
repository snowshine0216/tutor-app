// Pure: split a `git diff --cached -U0` into added and removed lines, each with the file it belongs to.
export type DiffLine = { path: string; text: string };

const step = (acc: { path: string; added: DiffLine[]; removed: DiffLine[] }, l: string) => {
  if (l.startsWith('--- ')) return { ...acc, path: l.replace(/^--- (a\/)?/, '') };
  if (l.startsWith('+++ ')) return l === '+++ /dev/null' ? acc : { ...acc, path: l.replace(/^\+\+\+ (b\/)?/, '') };
  if (l.startsWith('+')) return { ...acc, added: [...acc.added, { path: acc.path, text: l.slice(1) }] };
  if (l.startsWith('-')) return { ...acc, removed: [...acc.removed, { path: acc.path, text: l.slice(1) }] };
  return acc;
};

export const diffLines = (diff: string): { added: DiffLine[]; removed: DiffLine[] } => {
  const { added, removed } = diff.split('\n').reduce(step, { path: '', added: [], removed: [] });
  return { added, removed };
};
