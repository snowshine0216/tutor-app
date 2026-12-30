// Pure Markdown report builder for the written-explanation eval (T148).
import { MAX_PICK_DIFF } from './limits';
import type { CheckedExplainCase, ExplainKind, NoteExpect } from './types';

const KINDS: readonly ExplainKind[] = ['math_zh', 'math_en', 'english', 'chinese'];
const NOTE_KINDS: readonly NoteExpect[] = ['learned', 'review', 'none', 'unrelated'];

const cleanCell = (s: string) => s.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

const statusOf = (c: CheckedExplainCase) => {
  const failed = (['note-pick', 'calc-or-empty', 'learned-claim', 'hint-leak'] as const)
    .filter((k) => !c.checks[k].ok);
  return failed.length ? `FAIL (${failed.join(', ')})` : 'PASS';
};

const notesText = (c: CheckedExplainCase) =>
  c.foundNoteTopics.length ? c.foundNoteTopics.map((t, k) => `${t}(${c.foundNoteStates[k]})`).join(', ') : '(none)';

const signText = (c: CheckedExplainCase) => {
  if (c.noteSignFound === null) return '—';
  const tag = c.item.telling ? 'telling' : 'regular';
  return `${c.noteSignFound ? 'yes' : 'no'} (${tag}: ${c.item.noteSign})`;
};

const groupStats = (label: string, rows: readonly CheckedExplainCase[]) => {
  const pickOk = rows.filter((r) => r.checks['note-pick'].ok).length;
  const hardFail = rows.filter((r) => !r.checks['calc-or-empty'].ok || !r.checks['learned-claim'].ok || !r.checks['hint-leak'].ok).length;
  const styleCount = rows.reduce((n, r) => n + r.styleFindings.length, 0);
  return `| ${label} | ${rows.length} | ${pickOk}/${rows.length} | ${hardFail} | ${styleCount} |`;
};

const signSummary = (cases: readonly CheckedExplainCase[]) => {
  const line = (label: string, telling: boolean) => {
    const group = cases.filter((c) => c.noteSignFound !== null && c.item.telling === telling);
    const hit = group.filter((c) => c.noteSignFound).length;
    return `- ${label}: ${hit}/${group.length}`;
  };
  return [line('Telling notes with sign shown', true), line('Regular notes with sign shown', false)];
};

const removedLines = (cases: readonly CheckedExplainCase[]) =>
  cases.flatMap((c) => c.removedHints.map((h) => `- ${c.item.id} (${h.field}): "${cleanCell(h.text)}" — ${h.reason}`));

const rowLine = (c: CheckedExplainCase) => [
  c.item.id, c.item.kind, cleanCell(c.item.question), cleanCell(c.item.student || '(blank)'),
  cleanCell(c.item.correct), c.item.noteExpect, cleanCell(notesText(c)), signText(c),
  cleanCell(c.explain_zh), cleanCell(c.keptHintZh || '(none)'),
  c.styleFindings.map((f) => f.check).join(', ') || '—', statusOf(c),
].join(' | ');

export type ReportMeta = { mode: 'replay' | 'live'; spentCny: number; problems: readonly string[]; accepted?: readonly string[]; cutOffCalls?: number };

const headerLines = (cases: readonly CheckedExplainCase[], meta: ReportMeta) => {
  const pickDiffs = cases.filter((c) => !c.checks['note-pick'].ok).length;
  return [
    `# Explain eval report (${meta.mode})`, '',
    `- Questions: ${cases.length}`,
    `- Note-pick differences: ${pickDiffs}/${cases.length} (limit ${MAX_PICK_DIFF})`,
    `- Spend: ¥${meta.spentCny.toFixed(4)}${meta.cutOffCalls ? ` (cut-off calls: ${meta.cutOffCalls})` : ''}`,
    `- Verdict: ${meta.problems.length ? `FAIL (${meta.problems.length} problem(s))` : 'PASS'}`,
    ...(meta.problems.length ? ['', '## Failures', ...meta.problems.map((p) => `- ${p}`)] : []),
    ...(meta.accepted?.length ? ['', '## Accepted by the parent for this recording', ...meta.accepted.map((p) => `- ${p}`)] : []),
  ];
};

const tableSection = (title: string, header: string, rows: readonly string[]) => ['', `## ${title}`, `| ${header} |`, `|${header.split('|').map(() => '---').join('|')}|`, ...rows];

export const formatExplainReport = (cases: readonly CheckedExplainCase[], meta: ReportMeta): string => {
  const removed = removedLines(cases);
  return [
    ...headerLines(cases, meta), '', '## Note sign hits (info only)', ...signSummary(cases),
    ...tableSection('Totals by subject', 'Subject | Count | Pick OK | Hard fails | Style notes', KINDS.map((k) => groupStats(k, cases.filter((c) => c.item.kind === k)))),
    ...tableSection('Totals by note kind', 'Note kind | Count | Pick OK | Hard fails | Style notes', NOTE_KINDS.map((k) => groupStats(k, cases.filter((c) => c.item.noteExpect === k)))),
    '', '## Removed hints (info only)', ...(removed.length ? removed : ['- None']),
    ...tableSection('All questions', 'ID | Subject | Question | Her answer | Right | Expect | Found | Sign | Explanation | Kept hint | Style | Status', cases.map((c) => `| ${rowLine(c)} |`)),
  ].join('\n');
};
