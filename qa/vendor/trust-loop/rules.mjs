// Shared rule evaluation: compares a derived plan with typed runner results. Pure; the CLI loads files.
// Verdicts: PASS, FAIL (demonstrated violation), UNPROVEN (insufficient evidence), NOT_APPLICABLE.
export const RULE_IDS = Object.freeze([
  'correction.proof', 'boundary.validity', 'impact.coverage', 'behavior.proof', 'model.scope', 'model.freshness',
  'check.classes', 'classification', 'adapter',
]);
const RANK = { NOT_APPLICABLE: 0, PASS: 1, UNPROVEN: 2, FAIL: 3 };
const worst = (verdicts) => verdicts.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'PASS');
const result = (verdict, detail) => ({ verdict, detail });
const sameSet = (a = [], b = []) => a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);

const rowVerdict = (row) => {
  if (!row) return 'UNPROVEN';
  if (row.skipped !== false) return 'UNPROVEN';
  if (row.ok === false) return 'FAIL';
  return row.ok === true ? 'PASS' : 'UNPROVEN';
};

// Generated-input classes must report how many cases actually ran; zero or missing proves nothing.
const COUNT_FIELD = { property: 'cases', fuzz: 'corpus' };
const countProblem = (cls, envelope) => {
  const field = COUNT_FIELD[cls];
  const n = envelope?.[field];
  return field && !(Number.isInteger(n) && n > 0) ? `${cls} result reports no positive executed count (${field}=${n ?? 'missing'})` : null;
};

const evalClass = (ob, envelope, attempts) => {
  const attempt = attempts.findLast((a) => a.class === ob.class);
  if (!attempt) return result('UNPROVEN', `no recorded ${ob.class} attempt`);
  if (attempt.status === null || attempt.signal || attempt.error) return result('UNPROVEN', `${ob.class} attempt did not complete (${attempt.signal ?? attempt.error ?? 'no exit status'})`);
  if (attempt.status !== 0) return result('FAIL', `${ob.class} command exited ${attempt.status}`);
  if (!envelope) return result('UNPROVEN', `no typed ${ob.class} result`);
  const unproven = countProblem(ob.class, envelope);
  if (unproven) return result('UNPROVEN', unproven);
  const rows = envelope.assertions ?? [];
  if (!rows.length) return result('UNPROVEN', `${ob.class} result has zero cases`);
  const v = worst(rows.map(rowVerdict));
  return result(v, `${rows.length} ${ob.class} case(s): ${v}`);
};

const evalCase = (ob, envelope) => {
  if (!envelope) return result('UNPROVEN', `no typed ${ob.class} result for ${ob.id}`);
  const unproven = countProblem(ob.class, envelope);
  if (unproven) return result('UNPROVEN', unproven);
  const rows = ob.assertions.map((name) => [name, (envelope.assertions ?? []).find((r) => r.name === name)]);
  const missing = rows.filter(([, r]) => rowVerdict(r) === 'UNPROVEN').map(([n]) => n);
  const v = worst(rows.map(([, r]) => rowVerdict(r)));
  return result(v, missing.length ? `missing or skipped assertion(s): ${missing.join(', ')}` : `named assertion(s) ${v}`);
};

const evalFaultVariant = (fault, assertions) => {
  if (!fault.variant) return result('UNPROVEN', 'fault variant name missing');
  if (fault.killed === false) return result('FAIL', `fault variant ${fault.variant} survived`);
  const named = (fault.killedBy ?? []).some((n) => assertions.includes(n));
  return fault.killed === true && named
    ? result('PASS', `variant ${fault.variant} killed by ${fault.killedBy.join(', ')}`)
    : result('UNPROVEN', `variant ${fault.variant} not killed by a declared assertion`);
};

const evalFault = (ob, envelope) => {
  const faults = (envelope?.faults ?? []).filter((f) => f.behavior === ob.fault);
  if (!faults.length) return result('UNPROVEN', `no fault variant recorded for safeguard ${ob.fault}`);
  const evaluated = faults.map((f) => evalFaultVariant(f, ob.assertions));
  const v = worst(evaluated.map((r) => r.verdict));
  const issues = evaluated.filter((r) => r.verdict !== 'PASS').map((r) => r.detail);
  return result(v, issues.length ? issues.join('; ') : `${faults.length} variant(s) killed`);
};

const modelProblems = (run, declared) => [
  run.invariant !== declared.invariant && 'checked invariant differs from the declared invariant',
  !declared.symbols.every((s) => (run.coveredSymbols ?? []).includes(s)) && 'covered symbols omit declared symbols',
  !Array.isArray(run.assumptions) && 'assumptions must be listed',
  run.kind === 'bounded' && !(run.bounds && Object.keys(run.bounds).length) && 'bounded check must record its bounds',
  !['bounded', 'proof'].includes(run.kind) && 'kind must be bounded or proof',
  !(Number.isInteger(run.statesExplored) && run.statesExplored > 0) && 'search explored no states',
  !(run.brokenVariant?.id && Array.isArray(run.brokenVariant.counterexample)) && 'no known failing variant recorded',
].filter(Boolean);

const evalModelScope = (ob, envelope, models) => {
  const run = (envelope?.models ?? []).find((m) => m.id === ob.id);
  if (!run) return result('UNPROVEN', `no model result for ${ob.id}`);
  if (run.holds === false) return result('FAIL', `invariant violated: ${JSON.stringify(run.counterexample ?? [])}`);
  if (run.brokenVariant?.rejected === false) return result('FAIL', `verifier accepts broken variant ${run.brokenVariant.id}`);
  const problems = modelProblems(run, models[ob.id]);
  if (problems.length || run.holds !== true || run.brokenVariant?.rejected !== true || run.brokenVariant.counterexample.length === 0) {
    const extra = run.brokenVariant?.rejected !== true ? 'broken variant must report rejected:true' : 'model did not report holds:true with a counterexample for the broken variant';
    return result('UNPROVEN', problems.join('; ') || extra);
  }
  const label = run.kind === 'bounded' ? `bounded check, not a proof (${JSON.stringify(run.bounds)})` : 'proof';
  return result('PASS', `${label}; ${run.statesExplored} states; broken variant ${run.brokenVariant.id} rejected`);
};

const evalFreshness = (ob, models, currentModels) => {
  const declared = models[ob.id], current = currentModels?.[ob.id];
  if (!declared?.reviewed) return result('UNPROVEN', `model ${ob.id} has no reviewed correspondence record in the base policy`);
  if (!current) return result('UNPROVEN', `current inputs for model ${ob.id} were not measured`);
  const drift = [
    !sameSet(current.events, declared.reviewed.events) && `events ${JSON.stringify(current.events)} differ from reviewed ${JSON.stringify(declared.reviewed.events)}`,
    ...Object.entries(current.files ?? {}).filter(([p, h]) => declared.reviewed.files?.[p] !== h).map(([p]) => `${p} changed since reviewed revision ${declared.reviewed.revision}`),
  ].filter(Boolean);
  return drift.length
    ? result('UNPROVEN', `drift: ${drift.join('; ')}. Correspondence review and rerun required`)
    : result('PASS', `inputs match reviewed revision ${declared.reviewed.revision}`);
};

const evalCorrection = (ob, proofs) => {
  const proof = proofs[ob.id];
  if (!proof) return result('UNPROVEN', `no recorded before/after proof for correction ${ob.id}`);
  return result(proof.verdict, proof.problems.join('; ') || 'ledger row, failing-first case and passing control bound');
};

const evaluateObligation = (ob, ctx) => {
  if (ob.rule === 'correction.proof') return evalCorrection(ob, ctx.correctionProofs);
  const envelope = ctx.results.find((r) => r.type === ob.class);
  if (ob.rule === 'check.classes') return evalClass(ob, envelope, ctx.attempts);
  if (ob.rule === 'model.scope') return evalModelScope(ob, envelope, ctx.models);
  if (ob.rule === 'model.freshness') return evalFreshness(ob, ctx.models, ctx.currentModels);
  return ob.fault ? evalFault(ob, envelope) : evalCase(ob, envelope);
};

export const evaluatePlan = ({ plan, results = [], attempts = [], currentModels = {}, correctionProofs = {} }) => {
  const ctx = { results, attempts, currentModels, correctionProofs, models: plan.models ?? {} };
  const rows = [
    ...plan.obligations.map((ob) => ({ rule: ob.rule, id: ob.id, ...evaluateObligation(ob, ctx) })),
    ...plan.gaps.map((g) => ({ rule: g.rule, id: g.id, verdict: 'UNPROVEN', detail: g.reason })),
  ];
  const rules = Object.fromEntries(RULE_IDS.map((rule) => {
    const obligations = rows.filter((r) => r.rule === rule).map(({ rule: _r, ...o }) => o);
    return [rule, { verdict: obligations.length ? worst(obligations.map((o) => o.verdict)) : 'NOT_APPLICABLE', obligations }];
  }));
  return { overall: worst(rows.map((r) => r.verdict)), rules };
};
