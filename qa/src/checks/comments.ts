// C8: a comment that excuses a shortcut hides a root cause. Fix it, or cite the guarded correction (R…) it belongs to.
import { extract } from '../guards/extract';
import { isCode, isFixtureHolder, type Check, type Finding, type SourceFile } from './types';

const RATIONALIZING = /\b(for now|workaround|temporar(y|ily)|hack|should be fine|good enough)\b/i;
const citedIds = (comment: string) => comment.match(/\bR\d+\b/g) ?? [];

const commentOf = (line: string): string | null => {
  const trailing = line.match(/(?:^|[^:])\/\/(.*)$/);
  if (trailing) return trailing[1];
  return /^\s*(\/\*|\*)/.test(line) ? line : null;
};

// The cited correction must be declared by a guard (review #14), or any "R1" would silence the check.
const findingsIn = (f: SourceFile, known: ReadonlySet<string>): Finding[] => f.text.split('\n').flatMap((line, i) => {
  const c = commentOf(line);
  return c !== null && RATIONALIZING.test(c) && !citedIds(c).some((id) => known.has(id))
    ? [{ check: 'C8', path: f.path, line: i + 1, message: 'fix the root cause instead of explaining it away, or cite the guarded correction (R…, npm run guards) that tracks it' }]
    : [];
});

export const commentCheck: Check = {
  id: 'C8', guards: ['R20.1'],
  title: 'No rationalizing comments (for now, workaround, temporary, hack, should be fine)',
  run: (files) => {
    const known = new Set(extract(files).guards.map((g) => g.correction));
    return files.filter((f) => isCode(f.path) && !isFixtureHolder(f.path)).flatMap((f) => findingsIn(f, known));
  },
};
