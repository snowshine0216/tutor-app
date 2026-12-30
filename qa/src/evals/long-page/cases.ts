import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { SUBJECTS, truthOf } from '@tutor/shared';
import type { LoadedLongPageCases, LongPageCaseDef, LongPageSheetDef } from './types';

const checkSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('arith'), expr: z.string().min(1) }),
  z.object({ kind: z.literal('compare'), left: z.string().min(1), right: z.string().min(1) }),
  z.object({ kind: z.literal('none') }),
]);

const caseSchema = z.strictObject({
  label: z.string().min(1),
  kind: z.enum(['choose', 'fill', 'match', 'many', 'other']),
  sentence: z.string().min(1),
  options: z.array(z.string()),
  answer: z.string(),
  check: checkSchema,
});

const sheetSchema = z.strictObject({
  id: z.string().min(1),
  subject: z.enum(SUBJECTS),
  title: z.string().min(1),
  cases: z.array(caseSchema).min(1),
});

const fileSchema = z.strictObject({ sheets: z.array(sheetSchema).length(2) });

const verifyProblems = (cases: readonly LongPageCaseDef[], sheetId: string): string[] =>
  cases.filter((c) => c.check.kind !== 'none').flatMap((c) => {
    const truth = truthOf(c.check);
    return String(truth) === c.answer ? [] : [`${sheetId}#${c.label}: answer "${c.answer}" !== verify "${String(truth)}"`];
  });

const labelProblems = (sheet: LongPageSheetDef): string[] => {
  const labels = sheet.cases.map((c) => c.label);
  return new Set(labels).size === labels.length ? [] : [`${sheet.id}: duplicate labels`];
};

const compositionProblems = (sheets: readonly LongPageSheetDef[]): string[] => {
  const math = sheets.find((s) => s.subject === 'math');
  const english = sheets.find((s) => s.subject === 'english');
  const hasParts = (math?.cases ?? []).some((c) => /\(1\)/.test(c.label))
    && (math?.cases ?? []).some((c) => /\(2\)/.test(c.label))
    && (math?.cases ?? []).some((c) => /\(3\)/.test(c.label));
  return [
    ...(math && math.cases.length === 24 ? [] : ['expected math sheet with 24 questions']),
    ...(hasParts ? [] : ['math sheet must include a question with parts (1)(2)(3)']),
    ...(english && english.cases.length === 18 ? [] : ['expected english sheet with 18 questions']),
  ];
};

export const validateLongPageCases = (loaded: LoadedLongPageCases): string[] => [
  ...compositionProblems(loaded.sheets),
  ...loaded.sheets.flatMap((s) => [...labelProblems(s), ...verifyProblems(s.cases, s.id)]),
];

export const loadLongPageCases = (path: string): LoadedLongPageCases => {
  const raw = fileSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
  const loaded = { sheets: raw.sheets, cases: raw.sheets.flatMap((s) => s.cases) };
  const problems = validateLongPageCases(loaded);
  if (problems.length) throw new Error(`Invalid long-page cases: ${problems.join('; ')}`);
  return loaded;
};
