// Correction routing & safeguard validator (G05, G1/G3).
// Routes each mistake class to the earliest effective layer; rejects prose-only fixes for executable defects.
export const SAFEGUARD_LAYERS = Object.freeze([
  'architecture', 'types', 'static-check', 'executable-test', 'model-or-runtime', 'prose',
]);

const isExecutable = defect => defect?.executable !== false;

export const routeCorrection = (defect) => {
  const { kind } = defect;
  if (!isExecutable(defect)) return { layer: 'prose', reason: 'judgment call that no executable tool can decide' };
  const map = {
    'duplicate-owner': { layer: 'architecture', reason: 'consolidate to one state owner or typed decision boundary' },
    'invalid-state': { layer: 'types', reason: 'make illegal state unrepresentable with strict types or checked constructors' },
    'boundary-leak': { layer: 'static-check', reason: 'enforce module/import/purity boundary in AST or lint check' },
    'behavior-regression': { layer: 'executable-test', reason: 'add failing-first integration, journey, property, or mutation test' },
    'concurrency-or-lifecycle': { layer: 'model-or-runtime', reason: 'add bounded state exploration, lock/invariant check, and deterministic replay' },
  };
  return map[kind] ?? { layer: 'executable-test', reason: 'default executable defect to a deterministic failing-first check' };
};

export const validateCorrectionFix = ({ defect, appliedLayer, failedBeforeFix, passedAfterFix, ledgerUpdated }) => {
  const problems = [];
  if (isExecutable(defect) && appliedLayer === 'prose') {
    problems.push('prose-only fix is rejected for an executable defect; choose architecture, types, static-check, executable-test, or model-or-runtime');
  }
  if (!SAFEGUARD_LAYERS.includes(appliedLayer)) problems.push(`unknown safeguard layer: ${appliedLayer}`);
  if (isExecutable(defect) && failedBeforeFix !== true) problems.push('must demonstrate failure on the broken behavior before repair');
  if (isExecutable(defect) && passedAfterFix !== true) problems.push('must demonstrate pass after repair');
  if (ledgerUpdated !== true) problems.push('correction ledger must link to the live enforcer');
  return { ok: problems.length === 0, problems };
};

export const validateCorrectionEvidence = ({ expectedIds = [], executed = [] } = {}) => {
  const problems = [];
  if (!Array.isArray(expectedIds) || !expectedIds.length || new Set(expectedIds).size !== expectedIds.length) {
    return { ok: false, problems: ['expectedIds must be a nonempty unique list'] };
  }
  if (!Array.isArray(executed)) return { ok: false, problems: ['executed checks must be an array'] };
  const seen = new Set();
  for (const row of executed) {
    const id = row?.id;
    if (typeof id !== 'string' || !id.trim()) { problems.push('executed check missing id'); continue; }
    if (seen.has(id)) problems.push(`duplicate check result: ${id}`);
    seen.add(id);
    if (row.status !== 'PASS' || row.ok !== true) problems.push(`check ${id}: requires PASS with literal boolean ok: true`);
    if (row.skipped !== false) problems.push(`check ${id}: skipped witness cannot count as passing`);
    if (row.expectedFailureMatch !== true) problems.push(`check ${id}: unrelated failure cannot count as witness kill`);
  }
  for (const id of expectedIds) {
    if (!seen.has(id)) problems.push(`missing required correction check: ${id}`);
  }
  return { ok: problems.length === 0, problems };
};

// correction.proof: bind a ledger row to the exact case, its intended pre-fix failure and a passing control,
// using recorded runner results at the original and candidate revisions rather than boolean claims.
const findRow = (run, name) => (run?.result?.assertions ?? []).find((r) => r.name === name);
const passed = (row) => row?.ok === true && row.skipped === false;

const beforeProblems = (c, before) => {
  const row = findRow(before, c.assertion);
  if (before?.revision !== c.original) return [`before-run must execute at original revision ${c.original}`];
  if (!row || row.ok !== false || row.skipped !== false) return [`case ${c.assertion} did not fail before the fix`];
  if (row.failure?.kind !== 'assertion') return [`case ${c.assertion} failed with a ${row.failure?.kind ?? 'unknown'} setup failure, not the defect`];
  if (!String(row.failure.message ?? '').includes(c.expectedFailure)) return [`case ${c.assertion} failed for a reason other than the intended failure "${c.expectedFailure}"`];
  return [];
};

const controlProblems = (c, before, after) => {
  if (!Array.isArray(c.controls) || !c.controls.length) return ['correction needs at least one named passing control'];
  return c.controls.filter((n) => !passed(findRow(before, n)) || !passed(findRow(after, n)))
    .map((n) => `control ${n} must pass before and after the fix`);
};

const completed = (a) => a && Number.isInteger(a.status) && !a.signal && !a.error;
const attemptProblems = (attempts) => [
  ...(completed(attempts?.before) ? [] : ['before-run attempt did not complete (killed, timed out or unrecorded)']),
  ...(completed(attempts?.after) && attempts.after.status === 0 ? [] : ['after-run attempt did not complete with exit 0']),
];

export const validateCorrectionProof = ({ correction: c, before, after, candidate, attempts, ledgerIds = [] }) => {
  const problems = [
    ...attemptProblems(attempts),
    ...(ledgerIds.includes(c.ledger) ? [] : [`ledger row ${c.ledger} not found`]),
    ...(before?.result?.type === c.class && after?.result?.type === c.class ? [] : [`results must come from the ${c.class} runner`]),
    ...beforeProblems(c, before),
    ...(after?.revision === candidate && candidate !== c.original ? [] : ['after-run must execute at the candidate revision']),
    ...(passed(findRow(after, c.assertion)) ? [] : [`case ${c.assertion} does not pass after the fix`]),
    ...controlProblems(c, before, after),
  ];
  const fix = validateCorrectionFix({
    defect: { kind: c.kind }, appliedLayer: c.layer ?? routeCorrection({ kind: c.kind }).layer,
    failedBeforeFix: beforeProblems(c, before).length === 0, passedAfterFix: passed(findRow(after, c.assertion)),
    ledgerUpdated: ledgerIds.includes(c.ledger),
  });
  const all = [...new Set([...problems, ...fix.problems.filter((p) => /prose-only|unknown safeguard/.test(p))])];
  const stillFails = findRow(after, c.assertion)?.ok === false;
  return { ok: all.length === 0, verdict: all.length === 0 ? 'PASS' : (stillFails ? 'FAIL' : 'UNPROVEN'), problems: all };
};
