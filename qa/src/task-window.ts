// Pure: which commits make up a task (QD13). Its own commits (the message names it), plus unnamed commits right after
// one of them, so a follow-up that forgot the id still counts (review #5). A commit naming only other tasks ends the
// run, so a finished task never inherits a later task's changes.
import { tasksIn } from './merge';

export type CommitInfo = { sha: string; message: string };

export const taskCommits = (oldestFirst: readonly CommitInfo[], task: string): string[] =>
  oldestFirst.reduce<{ inTask: boolean; shas: string[] }>((acc, commit) => {
    const named = tasksIn([commit.message]);
    const inTask = named.length ? named.includes(task) : acc.inTask;
    return { inTask, shas: inTask ? [...acc.shas, commit.sha] : acc.shas };
  }, { inTask: false, shas: [] }).shas;
