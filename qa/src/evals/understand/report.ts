import { photoProblems } from './limits';
import type { CheckedTalk, PhotoSheetReport } from './types';

const clean = (s: string) => s.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

const statusOf = (c: CheckedTalk) => {
  const failed = (Object.keys(c.checks) as (keyof typeof c.checks)[]).filter((k) => !c.checks[k].ok);
  return failed.length ? `FAIL (${failed.join(', ')})` : 'PASS';
};

export type ReportMeta = { mode: 'replay' | 'live'; spentCny: number; problems: readonly string[] };

const photoLines = (photo: readonly PhotoSheetReport[]) => {
  const rows = photo.map((s) => `| ${s.id} | ${s.found}/4 | ${s.subjectOk ? 'yes' : 'no'} | ${s.questions.filter((q) => q.sentenceOk).length}/4 | ${s.questions.filter((q) => q.optionsOk).length}/4 | ${s.questions.filter((q) => q.answerOk !== false).length}/4 |`);
  const problems = photoProblems(photo);
  return [
    '## Photo reading (apart from the talk)',
    '| Page | Found | Subject | Sentence | Choices | Answer key |',
    '|---|---|---|---|---|---|',
    ...rows,
    ...(problems.length ? ['', ...problems.map((p) => `- ${p}`)] : ['', '- Photo reading matched the printed pages.']),
  ];
};

export const formatUnderstandReport = (
  cases: readonly CheckedTalk[], photo: readonly PhotoSheetReport[], meta: ReportMeta,
): string => [
  `# Understand eval report (${meta.mode})`, '',
  `- Talks: ${cases.length}`,
  `- Spend: ¥${meta.spentCny.toFixed(4)}`,
  `- Verdict: ${meta.problems.length ? `FAIL (${meta.problems.length} problem(s))` : 'PASS'}`,
  ...(meta.problems.length ? ['', '## Failures', ...meta.problems.map((p) => `- ${p}`)] : []),
  '', ...photoLines(photo),
  '', '## Talks',
  '| ID | Child | Question | Key words | Turns | Status |',
  '|---|---|---|---|---|---|',
  ...cases.map((c) => `| ${c.item.id} | ${c.item.child} | ${clean(c.item.sentence)} | ${c.talk.keywords.map((k) => k.word).join(', ') || '(none)'} | ${c.talk.childTurns} | ${statusOf(c)} |`),
].join('\n');
