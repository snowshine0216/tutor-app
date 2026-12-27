import { selectedReportProblems } from './blast/report-proof';
import type { JudgeInput } from './evidence-types';

export const reportProblems = (i: JudgeInput): string[] => {
  if (!i.treeClean) return ['commit your changes first, then run npm run verify'];
  if (!i.report) return ['no verify report: run npm run verify on the committed tree'];
  if (i.report.dirty) return ['the verify report came from a tree with uncommitted changes; run npm run verify again'];
  if (i.report.sha !== i.headSha) return [`stale report: verify ran on ${i.report.sha}, HEAD is ${i.headSha}; run npm run verify again`];
  if (!i.report.ok) return ['the verify report did not pass'];
  if (i.verification) {
    const gaps = selectedReportProblems(i.report, i.verification);
    if (gaps.length) return gaps;
  }
  return i.tests ? [] : ['the verify run recorded no test results; run npm run verify again'];
};
