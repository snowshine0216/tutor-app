// C8: a comment that explains a workaround away hides a root cause. Fix it, or cite the correction row (R…) it belongs to.
import { isCode, type Check, type Finding, type SourceFile } from './types';

const RATIONALIZING = /\b(for now|workaround|temporar(y|ily)|hack|should be fine|good enough)\b/i;
const CITES_ROW = /\bR\d+\b/;

const commentOf = (line: string): string | null => {
  const trailing = line.match(/(?:^|[^:])\/\/(.*)$/);
  if (trailing) return trailing[1];
  return /^\s*(\/\*|\*)/.test(line) ? line : null;
};

const findingsIn = (f: SourceFile): Finding[] => f.text.split('\n').flatMap((line, i) => {
  const c = commentOf(line);
  return c !== null && RATIONALIZING.test(c) && !CITES_ROW.test(c)
    ? [{ check: 'C8', path: f.path, line: i + 1, message: 'fix the root cause instead of explaining it away, or cite the CLAUDE.md correction row (R…) that tracks it' }]
    : [];
});

export const commentCheck: Check = {
  id: 'C8',
  title: 'No rationalizing comments (for now, workaround, temporary, hack, should be fine)',
  run: (files) => files.filter((f) => isCode(f.path)).flatMap(findingsIn),
};
