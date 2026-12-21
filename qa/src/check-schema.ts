// Pure: structural validation of the parsed native artifacts. A matching hash only proves the bytes; the shape is checked here.
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStep = (s: unknown): boolean => isObject(s) && typeof s.name === 'string' && typeof s.status === 'string';

export const reportShapeProblems = (report: unknown): string[] => {
  if (!isObject(report)) return ['report.json is not an object'];
  return [
    ...(typeof report.sha === 'string' ? [] : ['report.sha is not a string']),
    ...(typeof report.dirty === 'boolean' ? [] : ['report.dirty is missing or not the boolean false']),
    ...(typeof report.ok === 'boolean' ? [] : ['report.ok is not a boolean']),
    ...(typeof report.startedAt === 'string' ? [] : ['report.startedAt is not a string']),
    ...(Array.isArray(report.steps) ? [] : ['report.steps is not an array']),
    ...(Array.isArray(report.steps) && !report.steps.every(isStep) ? ['report.steps entries need a string name and status'] : []),
  ];
};

export const correctionsShapeProblems = (corrections: unknown): string[] =>
  isObject(corrections) && typeof corrections.rows === 'number' && Array.isArray(corrections.problems) && corrections.problems.every((p) => typeof p === 'string')
    ? []
    : ['corrections.json must be an object with a numeric rows and a problems array of strings'];

export const receiptShapeProblems = (receipt: unknown): string[] => {
  if (!isObject(receipt)) return ['receipt.json is not an object'];
  const strings = ['schema', 'runId', 'sha', 'startedAt'].filter((k) => typeof receipt[k] !== 'string');
  return [
    ...strings.map((k) => `receipt.${k} is missing or not a string`),
    ...(typeof receipt.dirty === 'boolean' ? [] : ['receipt.dirty is missing or not a boolean']),
    ...(isObject(receipt.files) && Object.values(receipt.files).every((h) => typeof h === 'string') ? [] : ['receipt.files is not a map of hashes']),
  ];
};
