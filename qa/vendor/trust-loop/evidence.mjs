// Validate recorded evidence; this authenticates file identity, not who produced it.
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { resolve, relative, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import { validateArtifactResult } from './artifact-result.mjs';
export const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const validateEvidence = ({ evidence, artifactRoot, task, runId, commit, expectedChecks, stage = 'full' }) => {
  const problems = [];
  if (!task || !runId || !/^[a-f0-9]{40}$/.test(commit ?? '')) problems.push('missing full candidate/run identity');
  if (!evidence || evidence.task !== task || evidence.runId !== runId || evidence.commit !== commit || evidence.clean !== true || evidence.stage !== stage)
    problems.push('missing, dirty, stale or wrong-stage evidence manifest');
  if (!Array.isArray(expectedChecks) || !expectedChecks.length || new Set(expectedChecks).size !== expectedChecks.length)
    problems.push('expectedChecks must be a nonempty unique authoritative set');
  const checks = evidence?.checks ?? [];
  if (!Array.isArray(checks)) return { ok: false, problems: [...problems, 'checks must be an array'] };
  const ids = checks.map(c => c.id);
  if (new Set(ids).size !== ids.length || ids.some(id => !expectedChecks?.includes(id)) || expectedChecks?.some(id => !ids.includes(id)))
    problems.push('missing, duplicate or unknown check identity');
  for (const check of checks) {
    if (check.status !== 'PASS' || typeof check.type !== 'string' || !check.type || !check.artifact || !/^[a-f0-9]{64}$/.test(check.sha256 ?? '')) {
      problems.push(`check ${check.id}: missing passing typed artifact`); continue;
    }
    try {
      if (!artifactRoot) throw Error('artifactRoot required');
      const root = realpathSync(artifactRoot), file = realpathSync(resolve(root, check.artifact));
      const rel = relative(root, file);
      if (rel.startsWith('..') || isAbsolute(rel) || !statSync(file).isFile()) throw Error('file missing or outside root');
      const bytes = readFileSync(file);
      if (digest(bytes) !== check.sha256) throw Error('file changed');
      validateArtifactResult(bytes, check, { task, runId, commit, stage });
    } catch (e) { problems.push(`check ${check.id}: ${e.message}`); }
  }
  return { ok: !problems.length, problems, checks };
};
