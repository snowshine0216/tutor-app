import { LONG_PAGE_CHECKS } from '../../long-page-proof';
import type { LongPageSheetReport } from './types';

export type ReportMeta = { mode: 'replay' | 'live'; spentCny: number; problems: readonly string[] };

const pageTable = (pages: readonly LongPageSheetReport[]) => [
  '## Pages',
  '| Page | Subject | Found | Time (ms) | Tokens (in/out/reason) | Finish |',
  '|---|---|---|---|---|---|',
  ...pages.map((p) => {
    const u = p.metrics.usage;
    return `| ${p.id} | ${p.subject} | ${p.foundCount}/${p.expectedCount} | ${p.metrics.latencyMs} | ${u.inputTokens}/${u.outputTokens}/${u.reasoningTokens ?? 0} | ${p.metrics.finishReason} |`;
  }),
];

const checkTable = (pages: readonly LongPageSheetReport[]) => [
  '## Checks',
  '| Page | Check | Result | Detail |',
  '|---|---|---|---|',
  ...pages.flatMap((p) => LONG_PAGE_CHECKS.map((name) => {
    const c = p.checks[name];
    return `| ${p.id} | ${name} | ${c.ok ? 'PASS' : 'FAIL'} | ${c.detail ?? ''} |`;
  })),
];

export const formatLongPageReport = (pages: readonly LongPageSheetReport[], meta: ReportMeta): string => [
  `# Long-page eval report (${meta.mode})`, '',
  `- Pages: ${pages.length}`,
  `- Spend: ¥${meta.spentCny.toFixed(4)}`,
  `- Verdict: ${meta.problems.length ? `FAIL (${meta.problems.length} problem(s))` : 'PASS'}`,
  ...(meta.problems.length ? ['', '## Failures', ...meta.problems.map((p) => `- ${p}`)] : []),
  '', ...pageTable(pages),
  '', ...checkTable(pages),
].join('\n');
