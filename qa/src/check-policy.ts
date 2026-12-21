// Report-only bridge to the pinned offline trust-loop runner (qa/vendor/trust-loop/).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { argValue, resolveBase } from './check-args';
import type { ModelDecl } from './check-model';
import type { Obligation } from './check-obligations';

export type PinManifest = {
  source: string;
  revision: string;
  cliVersion: string;
  cliDigest: string;
  adapterSchema: string;
  files: string[];
};

export type VendorPinResult = { ok: boolean; digest: string; expected: string; problems: string[] };
export type PlanGap = { id: string; rule: string; reason: string };
export type StageDecision = { decision: string; checks: string[]; reason?: string };

export type PolicyPlan = {
  schema: string;
  changedPaths: string[];
  changedCapabilities: string[];
  impactedCapabilities: string[];
  requiredClasses: string[];
  stages: Record<string, StageDecision>;
  obligations: Obligation[];
  models?: Record<string, ModelDecl>;
  gaps: PlanGap[];
  commands: Record<string, string>;
  ledger: string | null;
  identity?: { base: string; commit: string; worktree: boolean; cli: { version: string; digest: string } };
};

const VENDOR_REL = join('qa', 'vendor', 'trust-loop');
const ADAPTER_REL = join('.trust-loop', 'adapter.json');

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

const readPin = (vendorDir: string): PinManifest =>
  JSON.parse(readFileSync(join(vendorDir, 'PIN.json'), 'utf8')) as PinManifest;

export const verifyVendorPin = (root: string): VendorPinResult => {
  const vendorDir = join(root, VENDOR_REL);
  const pinPath = join(vendorDir, 'PIN.json');
  if (!existsSync(pinPath)) {
    return { ok: false, digest: '', expected: '', problems: [`missing ${VENDOR_REL}/PIN.json`] };
  }
  const pin = readPin(vendorDir);
  const missing = pin.files.filter((file) => !existsSync(join(vendorDir, file)));
  if (missing.length) {
    return { ok: false, digest: '', expected: pin.cliDigest, problems: missing.map((f) => `missing vendored file ${f}`) };
  }
  const digest = sha256(pin.files.map((f) => readFileSync(join(vendorDir, f), 'utf8')).join('\u0000'));
  const problems = digest === pin.cliDigest ? [] : [`runner digest mismatch: got ${digest}, expected ${pin.cliDigest}`];
  return { ok: problems.length === 0, digest, expected: pin.cliDigest, problems };
};

const isolatedEnv = (home: string): NodeJS.ProcessEnv => ({
  PATH: process.env.PATH,
  HOME: home,
  GIT_CONFIG_NOSYSTEM: '1',
});

const runVendorPlan = (root: string, base: string, worktree: boolean, home: string): PolicyPlan => {
  const cliPath = join(root, VENDOR_REL, 'trust-loop.mjs');
  const args = [cliPath, 'plan', '--repo', root, '--base', base, ...(worktree ? ['--worktree'] : [])];
  const res = spawnSync(process.execPath, args, { cwd: root, env: isolatedEnv(home), encoding: 'utf8' });
  if (res.status !== 0 && res.status !== 2) {
    throw new Error(`trust-loop plan failed (exit ${res.status}): ${res.stderr || res.stdout}`);
  }
  return JSON.parse(res.stdout) as PolicyPlan;
};

export const planChecks = (opts: { root: string; base: string; worktree?: boolean; home?: string }): PolicyPlan => {
  const pin = verifyVendorPin(opts.root);
  if (!pin.ok) throw new Error(`vendor pin check failed: ${pin.problems.join('; ')}`);
  const ownHome = opts.home ? null : mkdtempSync(join(tmpdir(), 'tutor-policy-home-'));
  try {
    return runVendorPlan(opts.root, opts.base, Boolean(opts.worktree), opts.home ?? ownHome!);
  } finally {
    if (ownHome) rmSync(ownHome, { recursive: true, force: true });
  }
};

const formatCommands = (plan: PolicyPlan): string => {
  const entries = Object.entries(plan.commands);
  return entries.length ? entries.map(([cls, cmd]) => `${cls} -> npm run ${cmd}`).join(', ') : '(none)';
};

const formatStages = (stages: Record<string, StageDecision>): string[] =>
  Object.entries(stages).map(([name, s]) => `  - ${name}: ${s.decision}${s.checks.length ? ` [${s.checks.join(', ')}]` : ''}`);

const diffLine = (plan: PolicyPlan): string => plan.changedPaths.length
  ? `diff: ${plan.changedPaths.length} changed path(s)${plan.identity ? ` against ${plan.identity.base}` : ''}`
  : `diff: EMPTY${plan.identity ? ` (${plan.identity.base} vs candidate)` : ''} - no changed paths, so nothing is required; this proves nothing about any change`;

export const formatPolicySummary = (plan: PolicyPlan): string => {
  const lines = [
    `check-policy (report-only) — schema ${plan.schema}`,
    diffLine(plan),
    `changed capabilities: ${plan.changedCapabilities.join(', ') || '(none)'}`,
    `impacted capabilities: ${plan.impactedCapabilities.join(', ') || '(none)'}`,
    `required classes: ${plan.requiredClasses.join(', ') || '(none)'}`,
    `mapped commands: ${formatCommands(plan)}`,
    'stages:',
    ...formatStages(plan.stages),
  ];
  if (!plan.gaps.length) return [...lines, 'gaps: (none)'].join('\n');
  const gapLines = plan.gaps.map((g) => `  - [${g.rule}] ${g.id}: ${g.reason}`);
  return [...lines, `gaps (${plan.gaps.length}):`, ...gapLines].join('\n');
};

const checkAdapterArg = (root: string, adapterArg: string | undefined): void => {
  if (!adapterArg) return;
  if (resolve(root, adapterArg) !== resolve(root, ADAPTER_REL)) {
    throw new Error(`custom adapter path ${adapterArg} is not supported; expected ${ADAPTER_REL}`);
  }
};

const runCli = (): void => {
  const args = process.argv.slice(2);
  const root = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).stdout.trim() || process.cwd();
  checkAdapterArg(root, argValue(args, '--adapter'));
  const choice = resolveBase(args, 'plan');
  if (!choice.ok) { console.error(choice.error); process.exit(2); }
  const plan = planChecks({ root, base: choice.base, worktree: choice.worktree });
  console.log(args.includes('--json') ? JSON.stringify(plan, null, 2) : formatPolicySummary(plan));
  process.exit(args.includes('--strict') && plan.gaps.length > 0 ? 2 : 0);
};

const isDirectRun = (): boolean => {
  try { return realpathSync(process.argv[1] ?? '') === fileURLToPath(import.meta.url); } catch { return false; }
};

if (isDirectRun()) runCli();
