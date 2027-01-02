// Pure schema, loader and contract validation for the 20 made-up explain eval questions (T148).
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { DEFAULT_KNOWLEDGE_TERM, SUBJECTS, truthOf, type Entry } from '@tutor/shared';
import { explainPrompt } from '../../../../backend/src/brain/prompts';
import type { ExplainCaseDef, ExplainNoteDef, ExplainSheetDef, LoadedExplainCases } from './types';

const checkSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('arith'), expr: z.string().min(1) }),
  z.object({ kind: z.literal('compare'), left: z.string().min(1), right: z.string().min(1) }),
  z.object({ kind: z.literal('none') }),
]);

const noteSchema = z.strictObject({
  id: z.number().int().positive(),
  subject: z.enum(SUBJECTS),
  topic: z.string().min(1),
  state: z.enum(['learned', 'review']),
  note: z.string().min(1),
  pitfalls: z.string(),
  telling: z.boolean(),
  sign: z.string().min(1),
});

const caseSchema = z.strictObject({
  id: z.string().min(1),
  kind: z.enum(['math_zh', 'math_en', 'english', 'chinese']),
  subject: z.enum(SUBJECTS),
  question: z.string().min(1),
  student: z.string(),
  correct: z.string().min(1),
  options: z.array(z.string().min(1)).optional(),
  skill: z.string().min(1),
  check: checkSchema,
  noteExpect: z.enum(['learned', 'review', 'none', 'unrelated']),
  expectedNoteId: z.number().int().positive().nullable(),
  unrelatedNoteIds: z.array(z.number().int().positive()).optional(),
  mistake: z.string().min(1),
  noteSign: z.string().min(1).nullable(),
  telling: z.boolean(),
});

const sheetSchema = z.strictObject({
  id: z.string().min(1),
  kind: z.enum(['math_zh', 'math_en', 'english', 'chinese']),
  subject: z.enum(SUBJECTS),
  noteIds: z.array(z.number().int().positive()),
  cases: z.array(caseSchema).length(4),
});

const fileSchema = z.strictObject({
  notes: z.array(noteSchema).min(1),
  sheets: z.array(sheetSchema).length(5),
});

export const countBy = <T, K extends string>(items: readonly T[], key: (item: T) => K): Record<string, number> =>
  items.reduce<Record<string, number>>((acc, item) => {
    const k = key(item);
    return { ...acc, [k]: (acc[k] ?? 0) + 1 };
  }, {});

const caseNoteProblems = (sheet: ExplainSheetDef, c: ExplainCaseDef, byId: ReadonlyMap<number, ExplainNoteDef>): string[] => {
  const expected = c.expectedNoteId === null ? undefined : byId.get(c.expectedNoteId);
  const matching = c.noteExpect === 'learned' || c.noteExpect === 'review';
  return [
    ...(matching && !expected ? [`${c.id}: missing expected note ${c.expectedNoteId}`] : []),
    ...(matching && expected && expected.state !== c.noteExpect ? [`${c.id}: expected state ${c.noteExpect}, got ${expected.state}`] : []),
    ...(matching && c.expectedNoteId !== null && !sheet.noteIds.includes(c.expectedNoteId) ? [`${c.id}: expected note not in sheet pool`] : []),
    ...(!matching && c.expectedNoteId !== null ? [`${c.id}: ${c.noteExpect} case must have expectedNoteId null`] : []),
    ...(c.noteExpect === 'unrelated' && !c.unrelatedNoteIds?.length ? [`${c.id}: unrelated case must name tempting note ids`] : []),
    ...(c.unrelatedNoteIds?.some((id) => !sheet.noteIds.includes(id)) ? [`${c.id}: unrelated note missing from sheet pool`] : []),
  ];
};

const noteProblems = (loaded: LoadedExplainCases, byId: ReadonlyMap<number, ExplainNoteDef>): string[] =>
  loaded.sheets.flatMap((sheet) => sheet.cases.flatMap((c) => caseNoteProblems(sheet, c, byId)));

const tellingProblems = (loaded: LoadedExplainCases): string[] => {
  const rulesBySubject = new Map(SUBJECTS.map((s) => [s, explainPrompt(s, [])]));
  return loaded.notes.filter((n) => n.telling).flatMap((n) =>
    rulesBySubject.get(n.subject)?.includes(n.sign)
      ? [`note ${n.id} (${n.topic}): sign "${n.sign}" already appears in fixed rules`]
      : []);
};

const verifyProblems = (cases: readonly ExplainCaseDef[]): string[] =>
  cases.filter((c) => c.check.kind !== 'none').flatMap((c) => {
    const truth = truthOf(c.check);
    return String(truth) === c.correct ? [] : [`${c.id}: correct "${c.correct}" !== verify "${String(truth)}"`];
  });

export const validateExplainCases = (loaded: LoadedExplainCases): string[] => {
  const byId = new Map(loaded.notes.map((n) => [n.id, n]));
  const kinds = countBy(loaded.cases, (c) => c.kind);
  const expects = countBy(loaded.cases, (c) => c.noteExpect);
  const blanks = loaded.cases.filter((c) => c.student === '').length;
  const telling = loaded.cases.filter((c) => c.telling).length;
  return [
    ...(loaded.cases.length === 20 ? [] : [`expected 20 cases, got ${loaded.cases.length}`]),
    ...(kinds.math_zh === 8 && kinds.math_en === 4 && kinds.english === 4 && kinds.chinese === 4 ? [] : ['subject counts differ from spec §2']),
    ...(expects.learned === 10 && expects.review === 4 && expects.none === 3 && expects.unrelated === 3 ? [] : ['note counts differ from spec §2']),
    ...(blanks === 2 ? [] : [`expected 2 blank answers, got ${blanks}`]),
    ...(telling >= 6 ? [] : [`expected at least 6 telling notes, got ${telling}`]),
    ...noteProblems(loaded, byId),
    ...tellingProblems(loaded),
    ...verifyProblems(loaded.cases),
  ];
};

export const entriesForSheet = (notes: readonly ExplainNoteDef[], sheet: ExplainSheetDef): Entry[] => {
  const allowed = new Set(sheet.noteIds);
  return notes.filter((n) => allowed.has(n.id)).map((n) => ({
    id: n.id, subject: n.subject, topic: n.topic, state: n.state,
    note: n.note, pitfalls: n.pitfalls, learnedOn: '', grade: '一年级', semester: '上半学期', term: DEFAULT_KNOWLEDGE_TERM, updated: 0,
  }));
};

export const loadExplainCases = (path: string): LoadedExplainCases => {
  const raw = fileSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
  const cases = raw.sheets.flatMap((s) => s.cases);
  const loaded: LoadedExplainCases = { notes: raw.notes, sheets: raw.sheets, cases };
  const problems = validateExplainCases(loaded);
  if (problems.length) throw new Error(`Invalid explain cases: ${problems.join('; ')}`);
  return loaded;
};
