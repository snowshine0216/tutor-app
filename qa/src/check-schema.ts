// Pure: structural validation of the parsed native artifacts. A matching hash only proves the bytes; the shape is checked here.
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
type Rule = { ok: (v: unknown) => boolean; msg: string };
const NONEMPTY: Rule = { ok: (v) => typeof v === 'string' && v.trim() !== '', msg: 'is missing or not a non-empty string' };
const STRING: Rule = { ok: (v) => typeof v === 'string', msg: 'is missing or not a string' };
const oneOf = (...values: string[]): Rule => ({ ok: (v) => typeof v === 'string' && values.includes(v), msg: `is not one of ${values.join(', ')}` });

// The statuses the real producers emit: Vitest JSON rows, verify steps, and Playwright journeys (plus journeys.ts's `unknown`).
const TEST_STATUS = oneOf('passed', 'failed', 'skipped', 'pending', 'todo');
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
  ...(Array.isArray(report.steps) ? rowProblems('report.steps', report.steps, { name: NONEMPTY, status: STEP_STATUS }) : ['report.steps is not an array']),
  ...journeyProblems(report.journeys),
];

export const reportShapeProblems = (report: unknown): string[] => {
  if (!isObject(report)) return ['report.json is not an object'];
  return [
    ...(typeof report.sha === 'string' ? [] : ['report.sha is not a string']),
    ...(typeof report.dirty === 'boolean' ? [] : ['report.dirty is missing or not the boolean false']),
    ...(typeof report.ok === 'boolean' ? [] : ['report.ok is not a boolean']),
    ...(typeof report.startedAt === 'string' ? [] : ['report.startedAt is not a string']),
    ...stepProblems(report),
  ];
};

export const correctionsShapeProblems = (corrections: unknown): string[] =>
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
