// C5: every correction the reviewed base guarded is still guarded in code (docs/SPEC-code-guards.md section 3).
import { CHANGES_PATH } from '../guards/change-list';
import { judgeCandidate } from '../guards/judge';
import type { Extraction } from '../guards/types';
import type { Check, Finding } from './types';

// integrity: no qa-allow marker silences a lost or malformed guard.
const finding = (message: string, path = CHANGES_PATH, line = 1): Finding => ({ integrity: true, check: 'C5', path, line, message });

const malformed = ({ problems }: Extraction): Finding[] =>
  problems.map((p) => finding(`${p.key ?? 'guard'}: ${p.message}`, p.path, p.line));

const unregistered = ({ guards }: Extraction, checkIds: readonly string[]): Finding[] =>
  guards.filter((g) => g.kind === 'check' && !checkIds.includes(g.title))
    .map((g) => finding(`${g.key}: check ${g.title} is not a registered check`, g.file, g.line));

export const correctionsCheck = (checkIds: readonly string[]): Check => ({
  id: 'C5',
  title: 'Every correction the reviewed base guarded is still guarded in code',
  run: (files, base, note) => {
    const judged = judgeCandidate(base?.tree, files);
    judged.notes.forEach((n) => note?.(n));
    return [...malformed(judged.candidate), ...unregistered(judged.candidate, checkIds), ...judged.problems.map((p) => finding(p))];
  },
});
