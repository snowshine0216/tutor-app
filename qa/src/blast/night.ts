export type MainCommit = { sha: string; parents: string[]; subject: string };
const merged = ({ subject, parents }: MainCommit) => parents.length > 1 || /\(#\d+\)$/.test(subject);

export const nightlyPlan = (commits: readonly MainCommit[]) => {
  const merges = commits.filter(merged);
  if (commits.length && !merges.length) throw new Error('main advanced without an identifiable merge');
  return { run: merges.length > 0, merges, direct: commits.filter(c => !merged(c)) };
};

export const failureSummary = (plan: ReturnType<typeof nightlyPlan>) =>
  ['Full Tutor verification failed. Merges since the last known good run:', ...plan.merges.map(m => `${m.sha} ${m.subject}`),
    ...plan.direct.map(m => `${m.sha} ${m.subject} (direct commit, not a merge)`)].join('\n');

export const mainCommits = (log: string): MainCommit[] =>
  log.trim().split('\n').filter(Boolean).map(row => {
    const [sha, ancestry, subject] = row.split('\0');
    if (!sha || !ancestry || subject === undefined) throw new Error('unreadable first-parent history');
    return { sha, parents: ancestry.split(' '), subject };
  });
