#!/usr/bin/env node
// Shared runner CLI: plan | run | verify. Exit 0 proved, 1 demonstrated violation, 2 insufficient evidence or configuration.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { derivePlan } from './obligations.mjs';
import { evaluatePlan } from './rules.mjs';
import { validateCorrectionProof } from './correct-check.mjs';
import { digest } from './evidence.mjs';
import { changedFiles, execIsolated, headCommit, isClean, readAt, resolveNative, resolveRev, withCheckoutAt } from './git-io.mjs';
import { canonicalJson, integrityProblems, ledgerIds, listAttemptFiles, loadResults, recordFiles } from './results.mjs';

export const CLI_VERSION = '1.0.0';
export const ADAPTER_PATH = '.trust-loop/adapter.json';
const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCES = ['adapter', 'obligations', 'rules', 'correct-check', 'evidence', 'artifact-result', 'git-io', 'results', 'trust-loop'];
export const cliDigestAt = (dir) => digest(SOURCES.map((s) => readFileSync(join(dir, `${s}.mjs`), 'utf8')).join('\u0000'));
export const cliIdentity = () => ({ version: CLI_VERSION, digest: cliDigestAt(HERE) });
const EXIT = { PASS: 0, FAIL: 1, UNPROVEN: 2 };

const parseAdapter = (text, side) => {
  if (text === null) return { adapter: null, gap: { id: side, rule: 'adapter', reason: `no ${side} adapter at ${ADAPTER_PATH}` } };
  try { return { adapter: JSON.parse(text) }; } catch { return { adapter: null, gap: { id: side, rule: 'adapter', reason: `${side} adapter is not valid JSON` } }; }
};

export const buildPlan = ({ repo, base, worktree = false }) => {
  const baseRev = resolveRev(repo, base), commit = headCommit(repo);
  const b = parseAdapter(readAt(repo, baseRev, ADAPTER_PATH), 'base');
  const candidateText = worktree ? (existsSync(join(repo, ADAPTER_PATH)) ? readFileSync(join(repo, ADAPTER_PATH), 'utf8') : null) : readAt(repo, 'HEAD', ADAPTER_PATH);
  const c = parseAdapter(candidateText, 'candidate');
  const plan = derivePlan({ base: b.adapter, candidate: c.adapter, changes: changedFiles(repo, baseRev, { worktree }) });
  const gaps = [...plan.gaps, ...[b.gap, c.gap].filter(Boolean)].sort((x, y) => `${x.rule}${x.id}`.localeCompare(`${y.rule}${y.id}`));
  const corrections = plan.corrections.map((x) => ({ ...x, original: resolveRev(repo, x.original) }));
  return { ...plan, gaps, corrections, seed: parseInt(commit.slice(0, 8), 16), identity: { base: baseRev, commit, worktree, cli: cliIdentity() } };
};

const STAGE = { unit: 'full', static: 'full', integration: 'full', browser: 'full', replay: 'replay' };
const runClass = ({ dir, cls, command, context, seed, resultDir, logPath }) => {
  const argv = resolveNative(dir, command);
  if (!argv) return { class: cls, command, status: null, error: 'unresolved native command' };
  mkdirSync(resultDir, { recursive: true });
  const env = { TRUST_LOOP_RESULT_DIR: resultDir, TRUST_LOOP_CONTEXT: JSON.stringify(context), TRUST_LOOP_STAGE: STAGE[cls] ?? 'deep', TRUST_LOOP_CHECK: cls, TRUST_LOOP_SEED: String(seed) };
  const res = execIsolated(argv, { cwd: dir, env });
  mkdirSync(dirname(logPath), { recursive: true });
  writeFileSync(logPath, `$ ${argv.join(' ')}\n${res.stdout}${res.stderr}`);
  return { class: cls, command, argv, status: res.status, signal: res.signal, error: res.error, durationMs: res.durationMs, logSha256: digest(readFileSync(logPath)) };
};

const attemptDirs = (runDir) => (existsSync(runDir) ? readdirSync(runDir).filter((d) => /^attempt-\d+$/.test(d)).sort((a, b) => a.split('-')[1] - b.split('-')[1]) : []);

const runCorrection = ({ repo, c, plan, task, runId, attemptDir }) => {
  const sub = `corrections/${c.id}`;
  const before = withCheckoutAt(repo, c.original, c.tests, (dir) => runClass({ dir, cls: c.class, command: plan.commands[c.class] ?? c.class, context: { task, runId, commit: c.original }, seed: plan.seed, resultDir: join(attemptDir, sub, 'before'), logPath: join(attemptDir, sub, 'before.log') }));
  const after = runClass({ dir: repo, cls: c.class, command: plan.commands[c.class] ?? c.class, context: { task, runId, commit: plan.identity.commit }, seed: plan.seed, resultDir: join(attemptDir, sub, 'after'), logPath: join(attemptDir, sub, 'after.log') });
  return [{ ...before, correction: c.id, phase: 'before' }, { ...after, correction: c.id, phase: 'after' }];
};

export const runCommand = ({ repo, base, task, runId, out }) => {
  const plan = buildPlan({ repo, base });
  const runDir = join(out, runId);
  const attemptDir = join(runDir, `attempt-${attemptDirs(runDir).length + 1}`);
  mkdirSync(attemptDir, { recursive: true });
  const context = { task, runId, commit: plan.identity.commit };
  const clean = isClean(repo);
  const attempts = plan.requiredClasses.filter((cls) => plan.commands[cls]).map((cls) => runClass({
    dir: repo, cls, command: plan.commands[cls], context, seed: plan.seed, resultDir: join(attemptDir, 'results', cls), logPath: join(attemptDir, 'logs', `${cls}.log`),
  }));
  const correctionAttempts = plan.corrections.flatMap((c) => runCorrection({ repo, c, plan, task, runId, attemptDir }));
  const files = listAttemptFiles(attemptDir);
  const receipt = { schema: 'trust-loop/run-v1', cli: cliIdentity(), task, runId, attempt: attemptDir.split('-').pop(), base: plan.identity.base, commit: plan.identity.commit, clean, seed: plan.seed, planSha256: digest(canonicalJson(plan)), attempts: [...attempts, ...correctionAttempts], files: recordFiles(attemptDir, files) };
  writeFileSync(join(attemptDir, 'receipt.json'), canonicalJson(receipt));
  // A correction's before-phase is expected to fail; that failure is the proof, not a violation.
  const all = receipt.attempts.filter((a) => a.phase !== 'before');
  const code = all.some((a) => a.status !== 0 && a.status !== null) ? 1 : (all.some((a) => a.status === null) || plan.gaps.length ? 2 : 0);
  return { code, receipt, attemptDir };
};

// Correction envelopes are read by their exact expected name; anything unparsable counts as absent.
const readEnvelope = (dir, cls, { task, runId }) => {
  const file = join(dir, `${STAGE[cls] ?? 'deep'}-${cls}.json`);
  let env = null;
  try { env = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null; } catch { env = null; }
  return env && env.task === task && env.runId === runId && env.type === cls ? env : null;
};

const correctionProofs = ({ repo, plan, attemptDir, task, runId, receipt }) => Object.fromEntries(plan.corrections.map((c) => {
  const attempt = (phase) => receipt.attempts.findLast((a) => a.correction === c.id && a.phase === phase);
  const sub = join(attemptDir, 'corrections', c.id);
  const [b, a] = ['before', 'after'].map((p) => readEnvelope(join(sub, p), c.class, { task, runId }));
  return [c.id, validateCorrectionProof({
    correction: c, candidate: plan.identity.commit, ledgerIds: ledgerIds(plan.ledger ? readAt(repo, 'HEAD', plan.ledger) : ''),
    before: { revision: b?.commit, result: b }, after: { revision: a?.commit, result: a },
    attempts: { before: attempt('before'), after: attempt('after') },
  })];
}));

const evidenceProblems = ({ repo, plan, receipt, attemptDir, task, runId }) => [
  ...(isClean(repo) ? [] : ['working tree is dirty; closure needs a committed tree']),
  ...(receipt.task === task && receipt.runId === runId ? [] : ['receipt is for another task or run']),
  ...(receipt.commit === plan.identity.commit ? [] : [`stale: results are for ${receipt.commit}, candidate is ${plan.identity.commit}`]),
  ...(receipt.clean ? [] : ['run executed on a dirty tree']),
  ...(receipt.cli?.digest === plan.identity.cli.digest ? [] : ['results came from a different runner revision']),
  ...(receipt.base === plan.identity.base ? [] : [`receipt base ${receipt.base} differs from ${plan.identity.base}`]),
  ...(receipt.planSha256 === digest(canonicalJson(plan)) ? [] : ['receipt plan differs from the plan recomputed now']),
  ...integrityProblems(attemptDir, receipt.files ?? [], listAttemptFiles(attemptDir)),
];

const nextCommand = (overall, args) => (overall === 'PASS' ? 'none — proved'
  : `${overall === 'FAIL' ? 'fix the failing obligation' : 'add the missing case, mapping or classification and write the test'}, commit, then: node ${join(HERE, 'trust-loop.mjs')} run ${args} && node ${join(HERE, 'trust-loop.mjs')} verify ${args}`);

export const verifyCommand = ({ repo, base, task, runId, out }) => {
  const plan = buildPlan({ repo, base });
  const runDir = join(out, runId);
  const attempts = attemptDirs(runDir);
  const args = `--repo ${repo} --base ${base} --task ${task} --run-id ${runId} --out ${out}`;
  if (!attempts.length) return { code: 2, verdict: { overall: 'UNPROVEN', mismatches: ['no recorded run'], next: nextCommand('UNPROVEN', args) } };
  const attemptDir = join(runDir, attempts.at(-1));
  const receipt = JSON.parse(readFileSync(join(attemptDir, 'receipt.json'), 'utf8'));
  const loaded = plan.requiredClasses.map((cls) => loadResults(join(attemptDir, 'results', cls), { task, runId, commit: plan.identity.commit }, [cls]))
    .reduce((acc, r) => ({ results: [...acc.results, ...r.results], mismatches: [...acc.mismatches, ...r.mismatches] }), { results: [], mismatches: [] });
  const currentModels = Object.fromEntries(Object.entries(plan.models).map(([id, m]) => [id, { events: m.events, files: Object.fromEntries(m.files.map((p) => [p, digest(readAt(repo, 'HEAD', p) ?? '')])) }]));
  const evaluation = evaluatePlan({ plan, results: loaded.results, attempts: receipt.attempts.filter((a) => !a.correction), currentModels, correctionProofs: correctionProofs({ repo, plan, attemptDir, task, runId, receipt }) });
  const mismatches = [...evidenceProblems({ repo, plan, receipt, attemptDir, task, runId }), ...loaded.mismatches];
  const overall = evaluation.overall === 'FAIL' ? 'FAIL' : (mismatches.length ? 'UNPROVEN' : evaluation.overall);
  const history = attempts.map((d) => ({ attempt: d, attempts: JSON.parse(readFileSync(join(runDir, d, 'receipt.json'), 'utf8')).attempts.map((a) => ({ class: a.class, status: a.status, phase: a.phase ?? null })) }));
  const verdict = { schema: 'trust-loop/verdict-v1', overall, identity: plan.identity, stages: plan.stages, rules: evaluation.rules, mismatches, history, next: nextCommand(overall, args) };
  writeFileSync(join(runDir, 'verdict.json'), canonicalJson(verdict));
  return { code: EXIT[overall], verdict };
};

const invokedDirectly = () => { try { return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); } catch { return false; } };
if (invokedDirectly()) {
  const [cmd, ...rest] = process.argv.slice(2);
  const arg = (f) => { const i = rest.indexOf(f); return i >= 0 ? rest[i + 1] : null; };
  const common = { repo: resolve(arg('--repo') ?? process.cwd()), base: arg('--base') ?? 'origin/HEAD' };
  const runArgs = { ...common, task: arg('--task') ?? 'TASK', runId: arg('--run-id') ?? 'local', out: resolve(arg('--out') ?? join(process.cwd(), '.trust-loop-runs')) };
  if (cmd === 'plan') {
    const plan = buildPlan({ ...common, worktree: rest.includes('--worktree') });
    console.log(canonicalJson(plan));
    process.exit(plan.gaps.length ? 2 : 0);
  } else if (cmd === 'run' || cmd === 'verify') {
    const res = cmd === 'run' ? runCommand(runArgs) : verifyCommand(runArgs);
    console.log(canonicalJson(cmd === 'run' ? { attemptDir: res.attemptDir, attempts: res.receipt.attempts.map(({ class: c, status, phase }) => ({ class: c, status, phase })) } : res.verdict));
    process.exit(res.code);
  } else {
    console.error('usage: trust-loop.mjs plan|run|verify --repo DIR --base REV [--worktree] [--task T --run-id ID --out DIR]');
    process.exit(2);
  }
}
