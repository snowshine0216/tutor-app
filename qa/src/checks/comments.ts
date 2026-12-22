// C8: a comment that excuses a shortcut hides a root cause. Fix it, or cite the correction row (R…) it belongs to.
import { LEDGER_FILE, parseLedger } from './corrections';
import { isCode, type Check, type Finding, type SourceFile } from './types';

const RATIONALIZING = /\b(for now|workaround|temporar(y|ily)|hack|should be fine|good enough)\b/i;
const citedRows = (comment: string) => comment.match(/\bR\d+\b/g) ?? [];

const commentOf = (line: string): string | null => {
  const trailing = line.match(/(?:^|[^:])\/\/(.*)$/);
  if (trailing) return trailing[1];
  return /^\s*(\/\*|\*)/.test(line) ? line : null;
};

// The cited row must exist in the ledger (docs/qa/corrections.md) (review #14), or any "R1" would silence the check.
const findingsIn = (f: SourceFile, rows: ReadonlySet<string>): Finding[] => f.text.split('\n').flatMap((line, i) => {
  const c = commentOf(line);
  return c !== null && RATIONALIZING.test(c) && !citedRows(c).some((id) => rows.has(id))
    ? [{ check: 'C8', path: f.path, line: i + 1, message: 'fix the root cause instead of explaining it away, or cite the docs/qa/corrections.md row (R…) that tracks it' }]
    : [];
});

export const commentCheck: Check = {
  id: 'C8', guards: ['R20.1'],
  title: 'No rationalizing comments (for now, workaround, temporary, hack, should be fine)',
  run: (files) => {
    const rows = new Set(parseLedger(files.find((f) => f.path === LEDGER_FILE)?.text ?? '').map((r) => r.id));
    return files.filter((f) => isCode(f.path)).flatMap((f) => findingsIn(f, rows));
  },
};
