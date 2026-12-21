// Load typed runner results and recorded receipts. Validates identity and integrity, never producer authenticity.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { digest } from './evidence.mjs';

export const canonicalJson = (value) => JSON.stringify(value, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]]))
  : v), 2);

const listJson = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : []);

export const loadResults = (dir, identity, classes) => listJson(dir).reduce((acc, file) => {
  let env;
  try { env = JSON.parse(readFileSync(join(dir, file), 'utf8')); } catch { return { ...acc, mismatches: [...acc.mismatches, `${file}: not JSON`] }; }
  const problem = env?.schema !== 'trust-loop/check-v1' ? 'not a trust-loop/check-v1 result'
    : ['task', 'runId', 'commit'].some((k) => env[k] !== identity[k]) ? 'stale or foreign result (task, run or commit differs)'
      : env.id !== env.type || !classes.includes(env.type) ? `unexpected check class ${env.type}`
        : acc.results.some((r) => r.type === env.type) ? `duplicate ${env.type} result`
          : !Array.isArray(env.assertions) ? 'assertions must be an array' : null;
  return problem
    ? { ...acc, mismatches: [...acc.mismatches, `${file}: ${problem}`] }
    : { ...acc, results: [...acc.results, env] };
}, { results: [], mismatches: [] });

export const recordFiles = (root, rels) => rels.map((path) => ({ path, sha256: digest(readFileSync(join(root, path))) }));

export const integrityProblems = (root, recorded, rels) => [
  ...recorded.filter((f) => !existsSync(join(root, f.path)) || digest(readFileSync(join(root, f.path))) !== f.sha256)
    .map((f) => `${f.path}: changed or removed after the run`),
  ...rels.filter((p) => !recorded.some((f) => f.path === p)).map((p) => `${p}: not recorded by the run`),
];

// Every JSON file under an attempt except its receipt, as paths relative to the attempt.
export const listAttemptFiles = (root, sub = '') => (existsSync(join(root, sub)) ? readdirSync(join(root, sub), { withFileTypes: true }) : [])
  .flatMap((d) => (d.isDirectory() ? listAttemptFiles(root, sub ? `${sub}/${d.name}` : d.name)
    : (d.name.endsWith('.json') && !(sub === '' && d.name === 'receipt.json') ? [sub ? `${sub}/${d.name}` : d.name] : [])))
  .sort();

export const ledgerIds = (text) => [...String(text ?? '').matchAll(/^\|\s*([A-Za-z][\w.-]*)\s*\|/gm)]
  .map((m) => m[1]).filter((id) => !/^(?:id|row|ref)$/i.test(id));
