import { exampleJourney, exampleProof } from './grade-fixture';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { symlinkSync, readFileSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { gradeBytes } from './grade';
import { taskVerdict } from './task-verdict';
import { gradeBinding, gradePolicyDigest } from './grade-files';
import { VERIFY_STEPS } from './steps';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((p) => rmSync(p, { recursive: true, force: true })));
const fixture = () => {
  const root = mkdtempSync(join(tmpdir(), 'tutor-grade-test-')); dirs.push(root);
  mkdirSync(join(root, 'qa/src'), { recursive: true }); mkdirSync(join(root, 'qa/evidence'), { recursive: true });
  mkdirSync(join(root, 'tasks'));
  writeFileSync(join(root, '.gitignore'), 'qa/runs/\n');
  writeFileSync(join(root, 'tasks/todo.md'), '- [ ] **T999** example\n  - Accept: rejects defects (unit)\n');
  for (const [file, data] of exampleProof('unused')) {
    if (file.startsWith('@run/')) continue;
    mkdirSync(resolve(root, file, '..'), { recursive: true });
    writeFileSync(join(root, file), data);
  }
  writeFileSync(join(root, 'qa/src/gate.ts'), 'trusted policy');
  mkdirSync(join(root, '.claude/skills/verify-tutor'), { recursive: true });
  mkdirSync(join(root, 'docs/qa'), { recursive: true });
  writeFileSync(join(root, '.claude/skills/verify-tutor/SKILL.md'), 'trusted skill');
  writeFileSync(join(root, 'docs/qa/corrections.md'), '| R1 | 2026-12-17 | example | test | test: qa/src/gate.ts :: rejects defects |\n');
  writeFileSync(join(root, 'qa/correction-cases.json'), JSON.stringify([{ id: 'R1', ref: 'test: qa/src/gate.ts :: rejects defects', names: ['rejects defects'] }]));
  writeFileSync(join(root, 'qa/evidence/T999.yaml'), 'task: T999\nacs:\n  - id: C1\n    kind: unit\n    text: expected behavior\n    evidence: ["test: qa/src/gate.ts :: rejects defects"]\n');
  const git = (...args: string[]) => {
    const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stderr);
    return r.stdout.trim();
  };
  git('init', '-b', 'grade-fixture'); git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-m', 'fixture');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  return { root, candidate: git('rev-parse', 'HEAD') };
};

describe('grade CLI hosted boundary', () => {
  it('hashes tracked policy source contents, excluding evidence and local runs', () => {
    const { root } = fixture(); const first = gradePolicyDigest(root);
    writeFileSync(join(root, 'qa/evidence/T999.yaml'), 'changed evidence');
    expect(gradePolicyDigest(root)).toBe(first);
    for (const file of ['qa/correction-cases.json', 'docs/qa/corrections.md', '.claude/skills/verify-tutor/SKILL.md']) {
      const before = gradePolicyDigest(root);
      writeFileSync(join(root, file), 'changed policy');
      expect(gradePolicyDigest(root)).not.toBe(before);
    }
    writeFileSync(join(root, 'qa/src/gate.ts'), 'weakened policy');
    expect(gradePolicyDigest(root)).not.toBe(first);
  });
  it('authenticates external hosted grade without ignored local reports, rejects tampering and missing trust', () => {
    const { root, candidate } = fixture();
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const statement = { schema: 1, task: 'T999', candidate, policyDigest: gradePolicyDigest(root), criteria: ['C1'], builderId: 'builder', runId: 'run-1', evidenceDigest: 'a'.repeat(64), runStartedAt: '2026-12-17T00:00:00.000Z', issuedAt: '2026-12-17T01:00:00.000Z', reviewer: { id: 'trusted', sessionId: 'fresh', freshContext: true, readOnly: true }, results: [{ id: 'C1', status: 'MET', evidence: ['tests.json'], finding: 'Inspected actual executed check' }], counterexample: 'Rejected stale candidate', unresolvedRisks: [] };
    const gradeDir = mkdtempSync(join(tmpdir(), 'tutor-signed-test-')); dirs.push(gradeDir);
    const grade = join(gradeDir, 'grade.json');
    const envelope = { statement, signature: sign(null, gradeBytes(statement), privateKey).toString('base64') };
    writeFileSync(grade, JSON.stringify(envelope));
    const env = { ...process.env, TUTOR_GRADE_PUBLIC_PEM: publicKey.export({ type: 'spki', format: 'pem' }).toString(), TUTOR_REVIEWER_ID: 'trusted', TUTOR_BUILDER_ID: 'builder' };
    const run = (args: string[], overrides = {}) => spawnSync(process.execPath, [resolve(import.meta.dirname, '../../node_modules/tsx/dist/cli.mjs'), resolve(import.meta.dirname, 'grade-cli.ts'), ...args], { cwd: root, encoding: 'utf8', env: { ...env, ...overrides } });
    const good = run(['T999', '--hosted', '--grade', grade]);
    expect(good.stderr).toBe(''); expect(good.status).toBe(0); expect(good.stdout).toContain('AUTHENTICATED');
    expect(run(['T999', '--hosted', '--grade', grade], { TUTOR_GRADE_PUBLIC_PEM: '' }).status).toBe(1);
    expect(run(['T999', '--request']).status).toBe(1);
    // A complete synthetic local run can request a grade, but only its signed reply passes.
    const runDir = join(root, 'qa/runs/run-1'); mkdirSync(runDir, { recursive: true });
    writeFileSync(join(root, 'qa/runs/latest'), runDir);
    writeFileSync(join(runDir, 'report.json'), JSON.stringify({ sha: candidate, dirty: false, ok: true, startedAt: statement.runStartedAt, journeys: [exampleJourney], steps: VERIFY_STEPS.map((step) => ({ ...step, status: 'pass' })) }));
    const tests = JSON.stringify([{ file: 'qa/src/gate.ts', name: 'rejects defects', status: 'passed' }]);
    writeFileSync(join(runDir, 'tests.json'), tests);
    for (const [file, value] of exampleProof(candidate)) {
      if (file.startsWith('@run/')) writeFileSync(join(runDir, file.slice(5)), value);
    }
    writeFileSync(join(runDir, 'screen.png'), 'fixture');
    const request = run(['T999', '--request']);
    expect(request.stderr).toBe(''); expect(request.status).toBe(1);
    const context = JSON.parse(request.stdout).context;
    const localStatement = { ...statement, ...context };
    writeFileSync(grade, JSON.stringify({ statement: localStatement, signature: sign(null, gradeBytes(localStatement), privateKey).toString('base64') }));
    expect(run(['T999', '--grade', grade]).status).toBe(0);
    writeFileSync(join(runDir, 'tests.json'), tests + '\n');
    expect(run(['T999', '--grade', grade]).status).toBe(1);
    writeFileSync(grade, JSON.stringify(envelope));
    expect(run(['T999', '--hosted', '--request']).status).not.toBe(0);
    writeFileSync(grade, JSON.stringify({ ...envelope, statement: { ...statement, evidenceDigest: 'b'.repeat(64) } }));
    expect(run(['T999', '--hosted', '--grade', grade]).status).toBe(1);
    writeFileSync(grade, JSON.stringify(envelope));
    writeFileSync(join(root, 'qa/feature-map.yaml'), exampleProof('unused').get('qa/feature-map.yaml')!);
    writeFileSync(join(root, 'qa/src/gate.ts'), 'dirty policy');
    expect(run(['T999', '--hosted', '--grade', grade]).status).toBe(1);
  });
});

it('binds hosted grades to the contract and cannot narrow policy review using since', () => {
  const { root } = fixture();
  const git = (...args: string[]) => {
    const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stderr);
  };
  const submission = join(root, 'qa/evidence/T999.yaml');
  const original = readFileSync(submission, 'utf8');
  writeFileSync(submission, original.replace('id: C1', 'id: C2'));
  expect(() => gradeBinding(root, 'T999', 'builder')).toThrow(/criterion/);
  writeFileSync(submission, 'since: HEAD\n' + original);
  writeFileSync(join(root, 'qa/correction-cases.json'), '[]');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-m', 'fixture policy change');
  expect(() => gradeBinding(root, 'T999', 'builder')).toThrow(/owner review/);
  expect(taskVerdict(root, 'T999')?.verdict.problems.join()).toContain('human AC');
});

it('hashes the tracked verification skill link without following its directory', () => {
  const { root } = fixture();
  const alias = '.agents/skills/verify-tutor';
  mkdirSync(join(root, '.agents/skills'), { recursive: true });
  symlinkSync('../../.claude/skills/verify-tutor', join(root, alias));
  expect(spawnSync('git', ['add', alias], { cwd: root }).status).toBe(0);
  const before = gradePolicyDigest(root);
  rmSync(join(root, alias));
  symlinkSync('../../.claude/skills', join(root, alias));
  expect(gradePolicyDigest(root)).not.toBe(before);
});
