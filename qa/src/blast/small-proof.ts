import { parentReviewedFromGit } from '../parent-review';
import { classifyGit } from './git';
import { selectedReportProblems } from './report-proof';
import { verificationProof } from './proof-files';
import { latestReport, latestRunDir } from '../task-verdict';
import { treeStatus } from '../tree-status';

export const confirmSmall = (root: string, hosted = false, classify = classifyGit): boolean => {
  if (parentReviewedFromGit(root).length > 0) return false;
  const blast = classify(root);
  if (blast.level !== 'Small') return false;
  if (treeStatus(root).trim()) throw new Error('commit changes before using Small verification');
  if (hosted) return true;
  const problems = selectedReportProblems(latestReport(root), verificationProof(root, latestRunDir(root)));
  if (problems.length) throw new Error(problems.join('; '));
  return true;
};
