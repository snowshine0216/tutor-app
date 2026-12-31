// Pure: structural validation of the parsed native artifacts. A matching hash only proves the bytes; the shape is checked here.
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
type Rule = { ok: (v: unknown) => boolean; msg: string };
const NONEMPTY: Rule = { ok: (v) => typeof v === 'string' && v.trim() !== '', msg: 'is missing or not a non-empty string' };
const STRING: Rule = { ok: (v) => typeof v === 'string', msg: 'is missing or not a string' };
const oneOf = (...values: string[]): Rule => ({ ok: (v) => typeof v === 'string' && values.includes(v), msg: `is not one of ${values.join(', ')}` });

// The statuses the real producers emit: Vitest JSON rows, verify steps, and Playwright journeys (plus journeys.ts's `unknown`).
export const NOT_RUN_TEST_STATUSES: readonly string[] = ['skipped', 'pending', 'todo'];
const TEST_STATUS = oneOf('passed', 'failed', ...NOT_RUN_TEST_STATUSES);
const STEP_STATUS = oneOf('pass', 'fail', 'skip');
const JOURNEY_STATUS = oneOf('passed', 'failed', 'skipped', 'timedOut', 'interrupted', 'unknown');

// One problem per bad field of every row, naming the array, index and field.
const rowProblems = (label: string, rows: readonly unknown[], rules: Record<string, Rule>): string[] =>
  rows.flatMap((row, i) => Object.entries(rules)
    .filter(([field, rule]) => !(isObject(row) && rule.ok(row[field])))
    .map(([field, rule]) => `${label}[${i}].${field} ${rule.msg}`));

export const testsShapeProblems = (tests: unknown): string[] =>
  Array.isArray(tests)
    ? rowProblems('tests.json', tests, { file: NONEMPTY, name: NONEMPTY, status: TEST_STATUS })
    : ['tests.json is not an array'];

const journeyStepProblems = (journeys: readonly unknown[]): string[] => journeys.flatMap((j, i) => {
  const steps = isObject(j) ? j.steps : undefined;
  if (steps === undefined) return [];
  return Array.isArray(steps)
    ? rowProblems(`report.journeys[${i}].steps`, steps, { name: NONEMPTY, path: STRING })
    : [`report.journeys[${i}].steps is not an array`];
});

const journeyProblems = (journeys: unknown): string[] => {
  if (journeys === undefined) return [];
  if (!Array.isArray(journeys)) return ['report.journeys is not an array'];
  return [...rowProblems('report.journeys', journeys, { title: NONEMPTY, status: JOURNEY_STATUS }), ...journeyStepProblems(journeys)];
};

const stepProblems = (report: Record<string, unknown>): string[] => [
  ...(Array.isArray(report.steps) ? rowProblems('report.steps', report.steps, { name: NONEMPTY, status: STEP_STATUS, command: NONEMPTY }) : ['report.steps is not an array']),
  ...journeyProblems(report.journeys),
];

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const stepNames = (report: Record<string, unknown>, status: string): string[] =>
  (Array.isArray(report.steps) ? report.steps : []).filter((s) => isObject(s) && s.status === status).map((s) => String((s as Record<string, unknown>).name));

// buildReport lists exactly the failed (resp. skipped) step names, so any other content contradicts the steps.
const listProblems = (report: Record<string, unknown>, field: 'failed' | 'skipped', status: string, verb: string): string[] => {
  const list = report[field];
  if (!isStrings(list)) return [`report.${field} is not an array of strings`];
  const actual = stepNames(report, status);
  return [
    ...list.filter((n) => !actual.includes(n)).map((n) => `report.${field} lists "${n}" but that step ${verb}`),
    ...actual.filter((n) => !list.includes(n)).map((n) => `report.${field} does not list "${n}"`),
  ];
};

export const reportShapeProblems = (report: unknown): string[] => {
  if (!isObject(report)) return ['report.json is not an object'];
  return [
    ...(typeof report.sha === 'string' ? [] : ['report.sha is not a string']),
    ...(typeof report.dirty === 'boolean' ? [] : ['report.dirty is missing or not the boolean false']),
    ...(typeof report.ok === 'boolean' ? [] : ['report.ok is not a boolean']),
    ...(typeof report.startedAt === 'string' ? [] : ['report.startedAt is not a string']),
    ...stepProblems(report),
    ...listProblems(report, 'failed', 'fail', 'did not fail'),
    ...listProblems(report, 'skipped', 'skip', 'was not skipped'),
  ];
};

const OUTCOME_STATUS = oneOf('passed', 'failed');

// Per-key outcomes: a failed key must also stand in `problems`, which is what the verdict reads.
const outcomeProblems = (corrections: unknown): string[] => {
  const { outcomes, problems } = isObject(corrections) ? corrections : {};
  if (!Array.isArray(outcomes)) return ['corrections.outcomes is not an array'];
  const failed = outcomes.filter((o) => isObject(o) && o.status === 'failed').map((o) => `corrections.outcomes fails ${String(o.key)} but corrections.problems is empty`);
  return [
    ...rowProblems('corrections.outcomes', outcomes, { key: NONEMPTY, status: OUTCOME_STATUS }),
    ...(Array.isArray(problems) && problems.length ? [] : failed),
  ];
};

export const checksShapeProblems = (checks: unknown): string[] =>
  Array.isArray(checks) && checks.length
    ? rowProblems('checks.json', checks, { id: NONEMPTY, status: OUTCOME_STATUS })
    : ['checks.json is not a non-empty array'];

export const correctionsShapeProblems = (corrections: unknown): string[] => [
  ...correctionsCoreProblems(corrections),
  ...outcomeProblems(corrections),
  ...(['groups', 'members'] as const).filter((f) => !(isObject(corrections) && isCount(corrections[f]))).map((f) => `corrections.${f} is not a nonnegative integer`),
];

const isCount = (v: unknown): boolean => Number.isSafeInteger(v) && (v as number) >= 0;

// The fields the bridge itself reads: rows and problems. The producer's other counts are checked on top.
export const correctionsCoreProblems = (corrections: unknown): string[] =>
  isObject(corrections) && Number.isSafeInteger(corrections.rows) && (corrections.rows as number) >= 0 && Array.isArray(corrections.problems) && corrections.problems.every((p) => typeof p === 'string')
    ? []
    : ['corrections.json must be an object with a nonnegative integer rows and a problems array of strings'];

export const receiptShapeProblems = (receipt: unknown): string[] => {
  if (!isObject(receipt)) return ['receipt.json is not an object'];
  const strings = ['schema', 'runId', 'sha', 'startedAt'].filter((k) => typeof receipt[k] !== 'string');
  return [
    ...strings.map((k) => `receipt.${k} is missing or not a string`),
    ...(typeof receipt.dirty === 'boolean' ? [] : ['receipt.dirty is missing or not a boolean']),
    ...(isObject(receipt.files) && Object.values(receipt.files).every((h) => typeof h === 'string') ? [] : ['receipt.files is not a map of hashes']),
  ];
};
