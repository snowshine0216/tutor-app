import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { SUBJECTS, truthOf, wordStandsIn } from '@tutor/shared';
import type { ChildKind, LoadedUnderstandCases, UnderstandCaseDef, UnderstandSheetDef } from './types';

const CHILDREN: readonly ChildKind[] = [
  'word', 'phrase_part', 'why', 'how', 'whole_meaning',
  'dont_twice', 'small_talk', 'ask_answer', 'same_word',
];

const checkSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('arith'), expr: z.string().min(1) }),
  z.object({ kind: z.literal('compare'), left: z.string().min(1), right: z.string().min(1) }),
  z.object({ kind: z.literal('none') }),
]);

const caseSchema = z.strictObject({
  id: z.string().min(1),
  kind: z.enum(['math_zh', 'math_en', 'english', 'chinese']),
  subject: z.enum(SUBJECTS),
  sentence: z.string().min(1),
  options: z.array(z.string()),
  answer: z.string().min(1),
  check: checkSchema,
  keywords: z.array(z.object({ word: z.string().min(1), meaning: z.string().min(1) })),
  parts: z.array(z.object({ id: z.string().min(1), text: z.string().min(1), from: z.string().min(1).optional() })).min(2).max(4),
  meaning: z.string().min(1),
  child: z.enum([
    'word', 'phrase_part', 'why', 'how', 'whole_meaning',
    'dont_twice', 'small_talk', 'ask_answer', 'same_word',
  ]),
});

const sheetSchema = z.strictObject({
  id: z.string().min(1),
  kind: z.enum(['math_zh', 'math_en', 'english', 'chinese']),
  subject: z.enum(SUBJECTS),
  title: z.string().min(1),
  cases: z.array(caseSchema).length(4),
});

const fileSchema = z.strictObject({ sheets: z.array(sheetSchema).length(6) });

export const countBy = <T, K extends string>(items: readonly T[], key: (item: T) => K): Record<string, number> =>
  items.reduce<Record<string, number>>((acc, item) => {
    const k = key(item);
    return { ...acc, [k]: (acc[k] ?? 0) + 1 };
  }, {});

const verifyProblems = (cases: readonly UnderstandCaseDef[]): string[] =>
  cases.filter((c) => c.check.kind !== 'none').flatMap((c) => {
    const truth = truthOf(c.check);
    return String(truth) === c.answer ? [] : [`${c.id}: answer "${c.answer}" !== verify "${String(truth)}"`];
  });

const wordProblems = (cases: readonly UnderstandCaseDef[]): string[] =>
  cases.flatMap((c) => c.keywords.flatMap((k) =>
    wordStandsIn(k.word, c.sentence, c.options) ? [] : [`${c.id}: key word "${k.word}" is not in the question`]));

const choiceNeedles = (cases: readonly UnderstandCaseDef[]) => {
  const choices = cases.filter((c) => c.options.length > 1);
  const am = choices.some((c) => c.options.join() === 'am,is,are');
  const aan = choices.some((c) => c.options.join() === 'a,an');
  const nested = choices.some((c) => /^\d+$/.test(c.answer)
    && [...c.sentence.matchAll(/\d+/g)].some((m) => m[0] !== c.answer && m[0].includes(c.answer)));
  return { choices: choices.length, am, aan, nested };
};

const countProblems = (loaded: LoadedUnderstandCases): string[] => {
  const kinds = countBy(loaded.cases, (c) => c.kind);
  const children = countBy(loaded.cases, (c) => c.child);
  const needles = choiceNeedles(loaded.cases);
  return [
    ...(loaded.cases.length === 24 ? [] : [`expected 24 cases, got ${loaded.cases.length}`]),
    ...(kinds.math_en === 8 && kinds.english === 8 && kinds.math_zh === 4 && kinds.chinese === 4 ? [] : ['subject counts differ from spec §5']),
    ...(CHILDREN.every((k) => (children[k] ?? 0) >= 2) ? [] : ['every scripted child pattern must be used at least twice']),
    ...(needles.choices >= 6 ? [] : [`expected at least 6 choice questions, got ${needles.choices}`]),
    ...(needles.am && needles.aan && needles.nested ? [] : ['choice questions must include am/is/are, a/an, and a number inside another number']),
  ];
};

export const validateUnderstandCases = (loaded: LoadedUnderstandCases): string[] => {
  const subjects = loaded.sheets.every((s) => s.cases.every((c) => c.subject === s.subject && c.kind === s.kind));
  return [
    ...countProblems(loaded),
    ...(subjects ? [] : ['each page must keep one subject']),
    ...verifyProblems(loaded.cases),
    ...wordProblems(loaded.cases),
  ];
};

export const loadUnderstandCases = (path: string): LoadedUnderstandCases => {
  const raw = fileSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
  const cases = raw.sheets.flatMap((s: UnderstandSheetDef) => s.cases);
  const loaded = { sheets: raw.sheets, cases };
  const problems = validateUnderstandCases(loaded);
  if (problems.length) throw new Error(`Invalid understand cases: ${problems.join('; ')}`);
  return loaded;
};
