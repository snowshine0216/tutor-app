import { describe, expect, it } from 'vitest';
import { taskCommits } from './task-window';

const c = (sha: string, message: string) => ({ sha, message });

describe('taskCommits: which commits make up a task (QD13)', () => {
  it('takes the commits naming the task and the unnamed ones right after them (a forgotten id still counts, review #5)', () => {
    const log = [c('a', 'feat: T44 journeys'), c('b', 'fix: typo in the config'), c('c', 'feat: T45 J2'), c('d', 'fix: unnamed after T45 work')];
    expect(taskCommits(log, 'T44')).toEqual(['a', 'b']);
  });
  it('a later task never leaks into an earlier one, even when a later commit mentions it in passing', () => {
    const log = [c('a', 'feat: T45 J2'), c('b', 'docs: T45 evidence'), c('c', 'feat: T55a manifests'), c('d', 'docs: T43 T45 logs re-captured')];
    expect(taskCommits(log, 'T45')).toEqual(['a', 'b', 'd']);
    expect(taskCommits(log, 'T55a')).toEqual(['c']);
  });
  it('matches whole ids only (T4 is not T45, T42 is not T42b)', () => {
    const log = [c('a', 'feat: T42b hardening'), c('b', 'feat: T42 P1 done'), c('c', 'feat: T45')];
    expect(taskCommits(log, 'T42')).toEqual(['b']);
    expect(taskCommits(log, 'T4')).toEqual([]);
  });
  it('QD15 (P2 review #8): a passing mention of another task does not end the window', () => {
    const log = [c('a', 'feat(qa): T50 add route'), c('b', 'fix: edge case, same bug as T18'), c('c', 'feat(qa): T51 runner')];
    expect(taskCommits(log, 'T50')).toEqual(['a', 'b']);
    expect(taskCommits(log, 'T18')).toEqual([]);
  });
  it('unnamed commits before the task\'s first commit are not its own', () => {
    expect(taskCommits([c('a', 'chore: bump'), c('b', 'feat: T46 J7')], 'T46')).toEqual(['b']);
  });
});
