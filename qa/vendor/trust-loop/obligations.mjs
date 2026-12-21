// Shared obligation planner: from a diff and the merged adapter, derive every required check and named case.
// Pure: no file system or Git access. The CLI supplies changes and adapters.
import { BOUNDARY_CLASSES, mergeAdapters, matchesAny, validateAdapter } from './adapter.mjs';

export const PLAN_SCHEMA = 'trust-loop/plan-v1';
export const BASELINE_CLASSES = Object.freeze(['unit', 'static']);
// Everything except prose (markdown-family docs, bare licence-style files) and the adapter itself needs a capability: code, manifests, lockfiles, CI and build files.
const PROSE = /\.(?:md|markdown|rst|adoc)$|(?:^|\/)(?:LICENSE|NOTICE|AUTHORS|CHANGELOG)(?:\.(?:md|txt))?$/;
const POLICY = /^\.trust-loop\/adapter\.json$/;
const needsClass = (p) => !PROSE.test(p) && !POLICY.test(p);
const sorted = (list) => [...new Set(list)].sort();
const byRuleThenId = (a, b) => `${a.rule}\u0000${a.id}`.localeCompare(`${b.rule}\u0000${b.id}`);

const reachable = (start, edges) => {
  const seen = new Set(start);
  const queue = [...start];
  while (queue.length) {
    const from = queue.shift();
    for (const e of edges) if (e.from === from && !seen.has(e.to)) { seen.add(e.to); queue.push(e.to); }
  }
  return sorted([...seen].filter((id) => !start.includes(id)));
};

const caseObligations = (cap, cases) => ['valid', 'invalid'].map((suffix) => {
  const id = `${cap.id}.${suffix}`;
  const c = cases[id];
  return c
    ? { obligation: { id, rule: 'boundary.validity', capability: cap.id, class: c.class, assertions: [...c.assertions] } }
    : { gap: { id, rule: 'boundary.validity', reason: `boundary ${cap.id} needs a named ${suffix}-example case` } };
});

const behaviorObligations = (cap, rule) => (cap.behaviors ?? []).flatMap((b) => {
  const base = { id: b.id, rule, capability: cap.id, class: b.class ?? 'unit', assertions: [...b.assertions] };
  return b.safeguard ? [base, { id: `${b.id}#fault`, rule, capability: cap.id, class: 'mutation', fault: b.id, assertions: [...b.assertions] }] : [base];
});

const modelObligations = (cap) => (cap.model
  ? ['model.scope', 'model.freshness'].map((rule) => ({ id: cap.model.id, rule, capability: cap.id, class: 'model' }))
  : []);

const STAGE_OF = { unit: 'full', static: 'full', integration: 'full', browser: 'full', property: 'deep', fuzz: 'deep', model: 'deep', mutation: 'deep', replay: 'replay' };
const PENDING = { decision: 'pending-authority', checks: [] };
export const stageDecisions = (classes, anyCode) => {
  const of = (stage) => classes.filter((c) => STAGE_OF[c] === stage);
  const decide = (stage) => (of(stage).length ? { decision: 'required', checks: of(stage) } : { decision: 'excluded', checks: [], reason: `no ${stage} obligation derived` });
  return {
    quick: anyCode ? { decision: 'optional', checks: of('full').filter((c) => c === 'unit') } : { decision: 'excluded', checks: [], reason: 'no code change' },
    full: decide('full'), deep: decide('deep'), replay: decide('replay'),
    live: { ...PENDING, reason: 'paid live probes need owner authorization' },
    hosted: { ...PENDING, reason: 'needs publication and observed remote CI' },
    release: { ...PENDING, reason: 'protected merge and release need the owner' },
  };
};

const capabilityClasses = (cap, isChanged) => [
  ...(isChanged ? (cap.boundaries ?? []).flatMap((b) => BOUNDARY_CLASSES[b] ?? []) : []),
  ...(cap.checks ?? []),
  ...(cap.model ? ['model'] : []),
];

export const derivePlan = ({ base = null, candidate = null, changes = [] }) => {
  const adapter = mergeAdapters(base, candidate);
  const configGaps = [['base', base], ['candidate', candidate]].filter(([, a]) => a)
    .flatMap(([side, a]) => validateAdapter(a).problems.map((reason) => ({ id: side, rule: 'adapter', reason })));
  const paths = sorted(changes.flatMap((c) => [c.path, c.from]).filter(Boolean));
  const caps = adapter.capabilities;
  const changed = caps.filter((cap) => paths.some((p) => matchesAny(p, cap.paths)));
  const changedIds = changed.map((c) => c.id);
  const impactedIds = reachable(changedIds, adapter.edges);
  const impacted = caps.filter((c) => impactedIds.includes(c.id));
  const unclassified = paths.filter((p) => needsClass(p) && !caps.some((c) => matchesAny(p, c.paths)) && !matchesAny(p, adapter.exempt));

  const boundaryRows = changed.filter((c) => (c.boundaries ?? []).some((b) => b === 'typed' || b === 'untrusted-input'))
    .flatMap((c) => caseObligations(c, adapter.cases));
  const correctionObs = adapter.corrections.filter((c) => adapter.newCorrections.includes(c.id))
    .map((c) => ({ id: c.id, rule: 'correction.proof', class: c.class }));
  const caseObs = [
    ...correctionObs,
    ...boundaryRows.filter((r) => r.obligation).map((r) => r.obligation),
    ...changed.flatMap((c) => behaviorObligations(c, 'behavior.proof')),
    ...impacted.flatMap((c) => behaviorObligations(c, 'impact.coverage')),
    ...[...changed, ...impacted].flatMap(modelObligations),
  ];
  const anyCode = changed.length > 0 || paths.some(needsClass);
  const requiredClasses = sorted([
    ...(anyCode ? BASELINE_CLASSES : []),
    ...changed.flatMap((c) => capabilityClasses(c, true)),
    ...impacted.flatMap((c) => capabilityClasses(c, false)),
    ...caseObs.map((o) => o.class),
  ]);
  const classObs = requiredClasses.map((cls) => ({ id: cls, rule: 'check.classes', class: cls }));
  const gaps = [
    ...configGaps,
    ...boundaryRows.filter((r) => r.gap).map((r) => r.gap),
    ...unclassified.map((p) => ({ id: p, rule: 'classification', reason: 'changed path matches no capability; classify or exempt it in the reviewed adapter' })),
    ...impacted.filter((c) => !(c.behaviors ?? []).length && !c.model).map((c) => ({ id: c.id, rule: 'impact.coverage', reason: 'affected consumer declares no behavior to test' })),
    ...requiredClasses.filter((cls) => !adapter.commands[cls]).map((cls) => ({ id: cls, rule: 'check.classes', reason: `no native command mapped for ${cls}` })),
  ].sort(byRuleThenId);
  return {
    schema: PLAN_SCHEMA,
    changedPaths: paths,
    changedCapabilities: sorted(changedIds),
    impactedCapabilities: impactedIds,
    requiredClasses,
    stages: stageDecisions(requiredClasses, anyCode),
    obligations: [...classObs, ...caseObs].sort(byRuleThenId),
    gaps,
    commands: Object.fromEntries(requiredClasses.filter((c) => adapter.commands[c]).map((c) => [c, adapter.commands[c]])),
    corrections: adapter.corrections.filter((c) => adapter.newCorrections.includes(c.id)),
    ledger: adapter.ledger,
    models: Object.fromEntries([...changed, ...impacted].filter((c) => c.model).map((c) => [c.model.id, c.model])),
  };
};
