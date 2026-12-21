// Pure: structural validation of the parsed native artifacts. A matching hash only proves the bytes; the shape is checked here.
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const nonEmpty = (v: unknown): boolean => typeof v === 'string' && v.length > 0;

// One problem per bad field of every row, naming the array, index and field.
const rowProblems = (label: string, rows: readonly unknown[], fields: Record<string, (v: unknown) => boolean>, kinds: Record<string, string>): string[] =>
  rows.flatMap((row, i) => Object.entries(fields)
    .filter(([field, ok]) => !(isObject(row) && ok(row[field])))
    .map(([field]) => `${label}[${i}].${field} is missing or not ${kinds[field]}`));

const KIND = { file: 'a non-empty string', name: 'a non-empty string', status: 'a string', title: 'a string' };
const isString = (v: unknown): boolean => typeof v === 'string';

export const testsShapeProblems = (tests: unknown): string[] =>
  Array.isArray(tests)
    ? rowProblems('tests.json', tests, { file: nonEmpty, name: nonEmpty, status: isString }, KIND)
    : ['tests.json is not an array'];

const stepProblems = (report: Record<string, unknown>): string[] => [
  ...(Array.isArray(report.steps) ? rowProblems('report.steps', report.steps, { name: nonEmpty, status: isString }, KIND) : ['report.steps is not an array']),
  ...(report.journeys === undefined ? [] : Array.isArray(report.journeys)
    ? rowProblems('report.journeys', report.journeys, { title: isString, status: isString }, KIND)
    : ['report.journeys is not an array']),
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
