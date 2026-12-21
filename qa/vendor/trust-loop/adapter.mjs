// Versioned project adapter: maps a repository's paths, dependencies, cases and native commands onto shared rules.
// Rule applicability and minimum checks stay in shared code; an adapter only binds them to one project.
export const ADAPTER_SCHEMA = 'trust-loop/adapter-v1';
export const CHECK_CLASSES = Object.freeze(['unit', 'static', 'integration', 'browser', 'property', 'fuzz', 'model', 'mutation', 'replay']);
export const BOUNDARY_CLASSES = Object.freeze({
  'untrusted-input': ['integration', 'property', 'fuzz'],
  'variable-input': ['property'],
  typed: ['integration'],
  concurrency: ['model', 'mutation'],
  'external-integration': ['replay'],
  'critical-invariant': ['mutation'],
});

const isNonEmptyStrings = (v) => Array.isArray(v) && v.length > 0 && v.every((s) => typeof s === 'string' && s.trim());
const dupes = (list) => list.filter((x, i) => list.indexOf(x) !== i);

const capabilityProblems = (cap) => {
  const p = [];
  if (!isNonEmptyStrings(cap.paths)) p.push(`capability ${cap.id}: paths must be nonempty`);
  for (const b of cap.boundaries ?? []) if (!BOUNDARY_CLASSES[b]) p.push(`capability ${cap.id}: unknown boundary ${b}`);
  for (const c of cap.checks ?? []) if (!CHECK_CLASSES.includes(c)) p.push(`capability ${cap.id}: unknown check class ${c}`);
  for (const b of cap.behaviors ?? []) {
    if (!b?.id || !isNonEmptyStrings(b.assertions)) p.push(`capability ${cap.id}: behavior needs id and named assertions`);
    if (b?.class && !CHECK_CLASSES.includes(b.class)) p.push(`behavior ${b.id}: unknown class ${b.class}`);
  }
  const m = cap.model;
  if (m && !(m.id && m.invariant && isNonEmptyStrings(m.symbols) && isNonEmptyStrings(m.events) && isNonEmptyStrings(m.files))) {
    p.push(`capability ${cap.id}: model needs id, invariant, symbols, events and files`);
  }
  return p.concat(dupes((cap.behaviors ?? []).map((b) => b?.id)).map((d) => `duplicate behavior ${d}`));
};

export const validateAdapter = (adapter) => {
  if (!adapter || adapter.schema !== ADAPTER_SCHEMA) {
    return { ok: false, problems: [`incompatible adapter schema ${adapter?.schema ?? '(none)'}; expected ${ADAPTER_SCHEMA}`] };
  }
  const caps = Array.isArray(adapter.capabilities) ? adapter.capabilities : [];
  const ids = caps.map((c) => c?.id);
  const problems = [
    ...(caps.length ? [] : ['capabilities must be a nonempty array']),
    ...dupes(ids).map((d) => `duplicate capability ${d}`),
    ...caps.flatMap(capabilityProblems),
    ...(adapter.edges ?? []).filter((e) => !ids.includes(e.from) || !ids.includes(e.to)).map((e) => `unresolved edge ${e.from} -> ${e.to}`),
    ...Object.entries(adapter.cases ?? {}).filter(([, c]) => !CHECK_CLASSES.includes(c?.class) || !isNonEmptyStrings(c?.assertions)).map(([id]) => `case ${id}: needs a known class and named assertions`),
    ...(adapter.corrections ?? []).filter((c) => !(c?.id && c.ledger && c.original && CHECK_CLASSES.includes(c.class) && c.assertion && c.expectedFailure && isNonEmptyStrings(c.controls) && isNonEmptyStrings(c.tests)))
      .map((c) => `correction ${c?.id}: needs id, ledger, original, class, assertion, expectedFailure, controls and tests`),
    ...Object.entries(adapter.commands ?? {}).filter(([k, v]) => !CHECK_CLASSES.includes(k) || typeof v !== 'string' || !/^[\w:.-]+$/.test(v)).map(([k]) => `command ${k}: unknown class or unsafe native command id`),
  ];
  return { ok: problems.length === 0, problems };
};

const union = (...lists) => [...new Set(lists.flat().filter(Boolean))].sort();
const byId = (list) => new Map((list ?? []).map((x) => [x.id, x]));

const mergeModel = (b, c) => {
  if (!b && !c) return undefined;
  const { reviewed: _ignored, ...cand } = c ?? {};
  return {
    ...cand, ...(b ?? {}),
    symbols: union(b?.symbols ?? [], cand.symbols ?? []),
    events: union(b?.events ?? [], cand.events ?? []),
    files: union(b?.files ?? [], cand.files ?? []),
    reviewed: b?.reviewed ?? null,
  };
};

const mergeCapability = (b, c) => {
  const behaviors = byId([...(c?.behaviors ?? []), ...(b?.behaviors ?? [])]);
  const model = mergeModel(b?.model, c?.model);
  return {
    id: (b ?? c).id,
    paths: union(b?.paths ?? [], c?.paths ?? []),
    boundaries: union(b?.boundaries ?? [], c?.boundaries ?? []),
    checks: union(b?.checks ?? [], c?.checks ?? []),
    behaviors: [...behaviors.values()].sort((x, y) => x.id.localeCompare(y.id)),
    ...(model ? { model } : {}),
  };
};

const edgeKey = (e) => `${e.from}\u0000${e.to}`;

// Requirements are the union of the reviewed base and the candidate. Exemptions, model review records and existing
// command mappings come from base only; a candidate may only map classes the base leaves unmapped.
export const mergeAdapters = (base, candidate) => {
  const b = base ?? {}, c = candidate ?? {};
  const bCaps = byId(b.capabilities), cCaps = byId(c.capabilities);
  const ids = union([...bCaps.keys()], [...cCaps.keys()]);
  const edges = new Map([...(c.edges ?? []), ...(b.edges ?? [])].map((e) => [edgeKey(e), { from: e.from, to: e.to }]));
  return {
    schema: ADAPTER_SCHEMA,
    capabilities: ids.map((id) => mergeCapability(bCaps.get(id), cCaps.get(id))),
    edges: [...edges.values()].sort((x, y) => edgeKey(x).localeCompare(edgeKey(y))),
    cases: { ...(c.cases ?? {}), ...(b.cases ?? {}) },
    commands: { ...(c.commands ?? {}), ...(b.commands ?? {}) },
    exempt: [...(b.exempt ?? [])],
    ledger: b.ledger ?? c.ledger ?? null,
    corrections: [...byId([...(c.corrections ?? []), ...(b.corrections ?? [])]).values()],
    newCorrections: (c.corrections ?? []).filter((x) => !byId(b.corrections).has(x.id)).map((x) => x.id).sort(),
  };
};

const globToRegExp = (glob) => new RegExp(`^${glob
  .replace(/[.+^${}()|[\]\\]/g, '\\$&')
  .replace(/\*\*\//g, '\u0001')
  .replace(/\*\*/g, '\u0000')
  .replace(/\*/g, '[^/]*')
  .replace(/\?/g, '[^/]')
  .replace(/\u0001/g, '(?:.*/)?')
  .replace(/\u0000/g, '.*')}$`);

export const matchesAny = (path, globs) => (globs ?? []).some((g) => globToRegExp(g).test(path));
