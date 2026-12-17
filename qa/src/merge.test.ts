import { describe, expect, it } from 'vitest';
import { judgeMerge, parseMergeArgs, tasksIn, type MergeInput } from './merge';

const sha = 'a1b2c3d4e5f6';
const base = (over: Partial<MergeInput> = {}): MergeInput => ({
  pr: {
    number: 5, state: 'OPEN', baseRefName: 'main', headRefOid: sha, isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN',
    hosted: {
      path: '.github/workflows/verify.yml', head_sha: sha, event: 'pull_request',
      status: 'completed', conclusion: 'success', pull_requests: [{ number: 5 }],
      jobs: ['verify-tutor', 'grade-tutor', 'approve-tutor'].map(name => ({ name, conclusion: 'success' })),
    },
    checks: [{ name: 'ci', state: 'SUCCESS' }],
    files: [{ path: 'web/src/check/view.ts', additions: 30, deletions: 4 }, { path: 'web/src/check/view.test.ts', additions: 40, deletions: 0 }],
  },
  headSha: sha,
  treeClean: true,
  report: { sha, dirty: false, ok: true },
  tasks: [{ task: 'T60', ok: true, problems: [], forParent: [], signed: [] }],
  ...over,
});
const reasons = (i: MergeInput) => judgeMerge(i).reasons;
const withFiles = (files: MergeInput['pr']['files']) => base({ pr: { ...base().pr, files } });

describe('judgeMerge: may the agent merge this PR without the parent?', () => {
  it('merges a small, proven, product-only PR with green checks', () => {
    expect(judgeMerge(base())).toEqual({ ok: true, reasons: [] });
  });

  it('requires trusted workflow evidence even when the rollup is green or absent', () => {
    expect(judgeMerge(base({ pr: { ...base().pr, hosted: undefined, checks: [] } })).ok).toBe(false);
    expect(judgeMerge(base({ pr: { ...base().pr, hosted: undefined } })).ok).toBe(false);
  });

  it('refuses a PR that is not open, not into main, a draft, not mergeable, behind, or with a failing check', () => {
    expect(reasons(base({ pr: { ...base().pr, state: 'MERGED' } }))).toEqual(['PR #5 is MERGED, not open']);
    expect(reasons(base({ pr: { ...base().pr, baseRefName: 'release' } }))).toEqual(['PR #5 targets release; merge:safe only merges into main']);
    expect(reasons(base({ pr: { ...base().pr, isDraft: true } }))).toEqual(['PR #5 is a draft']);
    expect(reasons(base({ pr: { ...base().pr, mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY' } }))).toEqual(['PR #5 is not cleanly mergeable (CONFLICTING, DIRTY): update the branch']);
    expect(reasons(base({ pr: { ...base().pr, mergeStateStatus: 'BEHIND' } }))).toEqual(['PR #5 is not cleanly mergeable (MERGEABLE, BEHIND): update the branch']);
    expect(reasons(base({ pr: { ...base().pr, checks: [{ name: 'ci', state: 'FAILURE' }, { name: 'lint', state: 'SKIPPED' }] } }))).toEqual(['check ci is FAILURE']);
  });

  it('refuses unless verify passed on this exact commit, checked out clean', () => {
    expect(reasons(base({ headSha: 'ffff' }))).toEqual([`check out the PR head ${sha} first (local HEAD is ffff)`]);
    expect(reasons(base({ treeClean: false }))).toEqual(['the working tree has uncommitted changes']);
    expect(reasons(base({ report: undefined }))).toEqual(['no verify report: run npm run verify']);
    expect(reasons(base({ report: { sha: 'old', dirty: false, ok: true } }))).toEqual(['the verify report is from old, not the PR head: run npm run verify']);
    expect(reasons(base({ report: { sha, dirty: false, ok: false } }))).toEqual(['npm run verify did not pass']);
  });

  it('refuses unless every task in the PR is PROVEN with no AC left for the parent', () => {
    expect(reasons(base({ tasks: [{ task: 'T60', ok: false, problems: ['AC1: no evidence'], forParent: [], signed: [] }] }))).toEqual(['T60 is not proven: AC1: no evidence']);
    expect(reasons(base({ tasks: [{ task: 'T60', ok: true, problems: [], forParent: ['H1 parent listens'], signed: [] }] }))).toEqual(['T60 has a human AC for the parent: H1 parent listens']);
    expect(reasons(base({ tasks: [{ task: 'T60', ok: true, problems: [], forParent: [], signed: ['H1 x (parent: 2026-12-11 ok)'] }] })))
      .toEqual(['T60 has a human AC (signed off: H1 x (parent: 2026-12-11 ok)); a sign-off is the parent\'s word, so the parent merges']);
  });

  it('requires trusted workflow evidence even when the rollup is green or absent', () => {
    expect(judgeMerge(base({ pr: { ...base().pr, hosted: undefined, checks: [] } })).ok).toBe(false);
    expect(judgeMerge(base({ pr: { ...base().pr, hosted: undefined } })).ok).toBe(false);
  });

  it('refuses a PR that touches a one-way door: harness, baselines, prompts, calculator, schema, dependencies', () => {
    const paths = ['qa/src/merge.ts', '.claude/settings.json', 'qa/evals/baselines/g.json', 'backend/src/brain/prompts.ts', 'backend/src/voice/persona.ts',
      'shared/src/verify.ts', 'backend/src/store/migrations.ts', 'package.json', 'web/package-lock.json'];
    const r = reasons(withFiles(paths.map((path) => ({ path, additions: 1, deletions: 0 }))));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatch(/^the PR touches files the parent reviews: /);
    paths.forEach((p) => expect(r[0]).toContain(p));
  });

  it('refuses more than 400 changed lines, and a file list GitHub may have cut at 100', () => {
    expect(reasons(withFiles([{ path: 'web/src/a.ts', additions: 300, deletions: 101 }]))).toEqual(['the PR changes 401 lines; merge:safe takes at most 400']);
    const many = Array.from({ length: 100 }, (_, n) => ({ path: `web/src/f${n}.ts`, additions: 1, deletions: 0 }));
    expect(reasons(withFiles(many))).toEqual(['the PR lists 100 files, so GitHub may have cut the list; the parent merges it']);
  });
});

describe('tasksIn: task ids named in the PR commits', () => {
  it('finds T<n> and T<n><letter> once each, in order', () => {
    expect(tasksIn(['feat(qa): T42b guard', 'fix: T43 server', 'docs: 2026-12-11 notes', 'chore: GT5 is not a task', 'feat: T42c merge', 'docs(qa): T42b T43, T44 logs'])).toEqual(['T42b', 'T43', 'T42c', 'T44']);
  });
  it('QD15 (P2 review #8): reads only the ids right after "type(scope): ", never a passing mention', () => {
    expect(tasksIn(['fix: T43 server; see T42b', 'docs(qa): logs re-captured after T47', 'fix: edge case, same bug as T18', 'feat(qa): T50 eval\n\nlike T18, see T49'])).toEqual(['T43', 'T50']);
    expect(tasksIn(['T51 without a type', 'docs(qa): spec and tasks (T38–T59)'])).toEqual([]);
  });
});

describe('T57 review: merge:safe holes', () => {
  it('C12-3: refuses a PR whose commits name no task (nothing was judged)', () => {
    expect(reasons(base({ tasks: [] }))).toEqual(['no commit names a task (QD15), so nothing was proven: the parent merges it']);
  });

  it('C3-7: a task id followed by a colon or a slash, or right after the colon, is named', () => {
    expect(tasksIn(['feat(qa): T60: guard', 'docs(qa): T52/T52b logs', 'feat(qa):T61 x'])).toEqual(['T60', 'T52', 'T52b', 'T61']);
    expect(tasksIn(['fix: same bug as T18'])).toEqual([]);
  });

  it('X12-5: only a number and --dry-run are understood; a typo is a usage error, never a real merge', () => {
    expect(parseMergeArgs(['5', '--dry-run'])).toEqual({ pr: '5', dryRun: true });
    expect(parseMergeArgs(['5'])).toEqual({ pr: '5', dryRun: false });
    expect(() => parseMergeArgs(['5', '--dryrun'])).toThrow(/usage/);
    expect(() => parseMergeArgs(['5', '--dry-run', 'x'])).toThrow(/usage/);
    expect(() => parseMergeArgs(['x'])).toThrow(/usage/);
  });
});
