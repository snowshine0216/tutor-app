export const REQUIRED_JOBS = ['verify-tutor', 'mutate-tutor', 'grade-tutor', 'approve-tutor'] as const;

export type HostedRun = {
  path: string; head_sha: string; event: string; status: string; conclusion: string | null;
  pull_requests: { number: number }[];
  jobs: { name: string; conclusion: string | null }[];
};

export const hostedProblems = (run: HostedRun | undefined, sha: string, pr: number): string[] => {
  if (!run || run.path !== '.github/workflows/verify.yml' || run.event !== 'pull_request'
    || run.head_sha !== sha || !run.pull_requests.some(p => p.number === pr)) {
    return ['no matching Tutor workflow for the PR head'];
  }
  if (run.status !== 'completed' || run.conclusion !== 'success') return ['Tutor workflow did not succeed'];
  return REQUIRED_JOBS.flatMap(name => {
    const jobs = run.jobs.filter(j => j.name === name);
    return jobs.length === 1 && jobs[0].conclusion === 'success' ? [] : [name + ' needs one successful result'];
  });
};
