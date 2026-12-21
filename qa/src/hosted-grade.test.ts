import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gradePolicyDigest } from './grade-files';

// These tests spawn the CLI or git child processes; a loaded CI runner needs far more than the 5 s default.
vi.setConfig({ testTimeout: 60_000 });

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((p) => rmSync(p, { recursive: true, force: true })));

const makeRepo = () => {
  const root = mkdtempSync(join(tmpdir(), 'tutor-hosted-grade-'));
  dirs.push(root);
  const git = (...args: string[]) => {
    const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stderr);
    return r.stdout.trim();
  };
  const commit = (msg: string) => {
    git('add', '.');
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-m', msg);
    return git('rev-parse', 'HEAD');
  };
  git('init', '-b', 'main');
  mkdirSync(join(root, 'qa/src'), { recursive: true });
  mkdirSync(join(root, 'qa/evidence'), { recursive: true });
  mkdirSync(join(root, 'tasks'), { recursive: true });
  writeFileSync(join(root, 'qa/src/gate.ts'), 'base policy\n');
  writeFileSync(join(root, 'tasks/acceptance.yaml'), 'T999: [C1:unit, H1:human]\n');
  const base = commit('init');

  git('checkout', '-b', 'feat/t999');
  writeFileSync(join(root, 'qa/evidence/T999.yaml'), 'task: T999\nacs:\n  - id: C1\n    kind: unit\n    text: expected\n    evidence: ["test: qa/src/gate.ts :: works"]\n  - id: H1\n    kind: human\n    text: owner reviews policy\n    evidence: ["parent: 2026-12-18 reviewed"]\n');
  writeFileSync(join(root, 'qa/src/app.ts'), 'export const x = 1;\n');
  const candidate = commit('feat(qa): T999 add verified behavior');
  return { root, base, candidate, commit };
};

const verdict = (
  root: string,
  candidate: string,
  overrides: Record<string, unknown> = {},
) => {
  const statement = {
    schema: 1,
    task: 'T999',
    candidate,
    policyDigest: gradePolicyDigest(root),
    criteria: ['C1', 'H1'],
    builderId: 'builder-agent',
    runId: '20261217-run',
    evidenceDigest: 'a'.repeat(64),
    runStartedAt: '2026-12-17T00:00:00.000Z',
    issuedAt: '2026-12-17T01:00:00.000Z',
    reviewer: { id: 'independent-reviewer', sessionId: 'fresh-1', freshContext: true, readOnly: true },
    counterexample: 'Rejected stale candidate',
    unresolvedRisks: [],
    results: [
      { id: 'C1', status: 'MET', evidence: ['tests.json'], finding: 'Checked passing test' },
      { id: 'H1', status: 'MET', evidence: ['qa/evidence/T999.yaml'], finding: 'Checked owner sign-off' },
    ],
    ...overrides,
  };
  return { statement };
};

const runHosted = (root: string, env: Record<string, string>) => spawnSync(
  process.execPath,
  [resolve(import.meta.dirname, '../../node_modules/tsx/dist/cli.mjs'), resolve(import.meta.dirname, 'hosted-grade.ts')],
  { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH ?? '', ...env } },
);

describe('hosted-grade Daybook-aligned verdict commit and unsigned verification', () => {
  it('fails closed cleanly without JSON.parse crash when no verdict and TUTOR_SIGNED_GRADES are empty', () => {
    const { root, base } = makeRepo();
    const res = runHosted(root, {
      TUTOR_BASE_SHA: base,
      TUTOR_SIGNED_GRADES: '',
      TUTOR_REVIEWER_ID: '',
      TUTOR_BUILDER_ID: '',
    });
    expect(res.status).toBe(1);
    expect(res.stderr).not.toContain('SyntaxError');
    expect(res.stderr).toContain('missing grade');
  });

  it('authenticates a committed grade-only tip qa/verdicts/T999.json with no key configured', () => {
    const { root, base, candidate, commit } = makeRepo();
    const policyBefore = gradePolicyDigest(root);
    const envelope = verdict(root, candidate);

    mkdirSync(join(root, 'qa/verdicts'), { recursive: true });
    writeFileSync(join(root, 'qa/verdicts/T999.json'), `${JSON.stringify(envelope, null, 2)}\n`);
    commit('chore(qa): T999 signed grade');
    expect(gradePolicyDigest(root)).toBe(policyBefore);

    const ok = runHosted(root, {
      TUTOR_BASE_SHA: base,
      TUTOR_SIGNED_GRADES: '',
      TUTOR_REVIEWER_ID: '',
      TUTOR_BUILDER_ID: '',
    });
    expect(ok.stderr).toBe('');
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain(`Authenticated T999 ${candidate}`);
  });

  it('rejects missing verdict, mixed code+verdict commit, stale verdict after code edit, self-grading and reviewer pin mismatch', () => {
    const { root, base, candidate, commit } = makeRepo();

    // Missing verdict with key set
    const missing = runHosted(root, { TUTOR_BASE_SHA: base, TUTOR_SIGNED_GRADES: '' });
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain('T999');

    // Mixed commit touching both verdict and code
    mkdirSync(join(root, 'qa/verdicts'), { recursive: true });
    writeFileSync(join(root, 'qa/verdicts/T999.json'), JSON.stringify(verdict(root, candidate)));
    writeFileSync(join(root, 'qa/src/app.ts'), 'export const x = 2;\n');
    const mixed = commit('feat(qa): T999 smuggled code with verdict');
    expect(runHosted(root, { TUTOR_BASE_SHA: base, TUTOR_SIGNED_GRADES: '' }).status).toBe(1);

    // Self-grading even with valid key
    writeFileSync(join(root, 'qa/verdicts/T999.json'), JSON.stringify(verdict(root, mixed, {
      reviewer: { id: 'builder-agent', sessionId: 's', freshContext: true, readOnly: true },
    })));
    const selfGraded = commit('chore(qa): T999 self grade');
    expect(runHosted(root, { TUTOR_BASE_SHA: base }).status).toBe(1);

    // Valid grade-only commit fails if explicit TUTOR_REVIEWER_ID pin mismatches
    writeFileSync(join(root, 'qa/verdicts/T999.json'), JSON.stringify(verdict(root, selfGraded)));
    commit('chore(qa): T999 good grade');
    expect(runHosted(root, { TUTOR_BASE_SHA: base, TUTOR_REVIEWER_ID: 'other-reviewer' }).status).toBe(1);

    // Stale verdict after another code commit
    writeFileSync(join(root, 'qa/src/app.ts'), 'export const x = 3;\n');
    commit('fix(qa): T999 edit after grade');
    expect(runHosted(root, { TUTOR_BASE_SHA: base }).status).toBe(1);
  });

  it('retains compatibility with explicit TUTOR_SIGNED_GRADES JSON for a direct candidate commit', () => {
    const { root, base, candidate } = makeRepo();
    const envelope = verdict(root, candidate);
    const res = runHosted(root, {
      TUTOR_BASE_SHA: base,
      TUTOR_SIGNED_GRADES: JSON.stringify({ T999: envelope }),
    });
    expect(res.stderr).toBe('');
    expect(res.status).toBe(0);
    expect(res.stdout).toContain(`Authenticated T999 ${candidate}`);
  });
});
