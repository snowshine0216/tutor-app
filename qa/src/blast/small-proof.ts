import { classifyGit } from './git';
import { selectedReportProblems } from './report-proof';
import { verificationProof } from './proof-files';
import { latestReport, latestRunDir } from '../task-verdict';
import { treeStatus } from '../tree-status';

export const confirmSmall = (root: string, hosted = false): boolean => {
  const blast = classifyGit(root);
  if (blast.level !== 'Small') return false;
  if (treeStatus(root).trim()) throw new Error('commit changes before using Small verification');
  if (hosted) return true;
  const problems = selectedReportProblems(latestReport(root), verificationProof(root, latestRunDir(root)));
  if (problems.length) throw new Error(problems.join('; '));
  return true;
};
