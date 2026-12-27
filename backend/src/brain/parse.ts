// Tolerant JSON extraction + zod validation of model replies. Math truth still comes from @tutor/shared verify.
import { z } from 'zod';
import { cleanTip, fixItem, parseFigure, SUBJECTS, type FigureInfo, type GradedItem, type PracticeItem, type StudyPoint, type Subject, type Tip } from '@tutor/shared';
import { repairPoints, withQuestionList } from './reading-fields';

export const extractJson = (text: string): unknown => {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('No JSON object in model reply');
  return JSON.parse(text.slice(a, b + 1));
};

const text = z.preprocess((v) => (v === null || v === undefined ? '' : String(v)), z.string());
const optText = z.preprocess((v) => (v === null || v === undefined ? undefined : String(v)), z.string().optional());
const bool = z.preprocess((v) => (typeof v === 'string' ? v.trim().toLowerCase() === 'true' : Boolean(v)), z.boolean());
// figure.extract: invalid regions degrade to `uncertain` inside parseFigure; an absent field (old recording) stays absent.
export const figureField = z.preprocess(parseFigure, z.custom<FigureInfo>().optional());
const errorType = z.preprocess((v) => (v === 'none' || v === null || v === undefined ? '' : String(v)), z.string());

const check = z.union([
  z.object({ kind: z.literal('arith'), expr: z.coerce.string() }),
  z.object({ kind: z.literal('compare'), left: z.coerce.string(), right: z.coerce.string() }),
  z.object({ kind: z.literal('representation'), target: z.coerce.string(), form: z.enum(['addition', 'subtraction', 'predecessor', 'tens_ones']) }),
  z.object({ kind: z.literal('match'), expected: z.coerce.string() }),
  z.object({ kind: z.literal('equation') }),
  z.object({ kind: z.literal('none') }),
]).catch({ kind: 'none' });

const gradeItem = z.object({
  n: z.coerce.number().optional().catch(undefined), part: optText, // one odd field must not sink the whole reply
  question: text, translation: optText, options: z.array(text).transform((a) => a.slice(0, 10)).optional().catch(undefined), student_answer: text, read_confidence: z.coerce.number().optional().catch(undefined),
  correct_answer: text, accepted_answers: z.array(text).transform((a) => a.slice(0, 8)).optional().catch(undefined), is_correct: bool, check, skill: optText, error_type: errorType,
  explain_zh: optText, explain_en: optText, hint_zh: optText, hint_en: optText, figure: figureField,
});

const printedNumber = z.union([z.number(), z.string().trim().min(1).transform(Number)]).pipe(z.number().int().positive());
const matchingRow = z.object({
  n: printedNumber, left: z.string().trim().min(1), selected: z.array(text).optional(),
  expected: optText, read_confidence: z.coerce.number().optional().catch(undefined),
});
export type MatchingSection = { section: string; options: string[]; rows: z.infer<typeof matchingRow>[] };

export const subjectField = z.preprocess(v => (typeof v === 'string' ? v.trim().toLowerCase() : v), z.enum(SUBJECTS));

const gradeReply = z.object({
  subject: subjectField.catch('math'),
  title: text,
  skipped: z.array(text).transform(a => a.filter(note => note.trim())).catch([]).default([]),
  notes: z.array(text).transform((a) => a.slice(0, 12)).optional().catch(undefined),
  points: z.unknown().optional(),
  rightOptions: z.unknown().optional(), matching: z.unknown().optional(),
  items: z.array(z.unknown()),
});

export type GradeReply = { subject: Subject; title: string; skipped: string[]; omitted?: string[]; notes?: string[]; points?: StudyPoint[]; items: GradedItem[]; rightOptions?: string[]; matching?: MatchingSection[] };

const object = z.record(z.string(), z.unknown());
const MAX_GRADE_ROWS = 30;
const MAX_MATCH_OPTIONS = 30;
const gradeLabel = (raw: unknown, position: number) => {
  const fields = object.safeParse(raw).data;
  const n = printedNumber.safeParse(fields?.n).data ?? position;
  const part = typeof fields?.part === 'string' || typeof fields?.part === 'number' ? String(fields.part).trim() : '';
  return `第${n}题${part ? `（${part}）` : ''}`;
};

const eachReadable = <T>(rows: unknown[], limit: number, parse: (v: unknown) => T | undefined, label: (v: unknown, i: number) => string) => {
  const good: T[] = [], omitted: string[] = [];
  rows.forEach((raw, i) => {
    const value = i < limit ? parse(raw) : undefined;
    if (value === undefined) omitted.push(label(raw, i + 1));
    else good.push(value);
  });
  return { good, omitted };
};

// An item without its question is damaged too: it is named by its own place on the page.
const readableItem = (raw: unknown) => {
  const item = gradeItem.safeParse(raw).data;
  return item?.question.trim() ? item : undefined;
};

const optionText = z.union([z.string().trim().min(1), z.number()]).transform(String);

const parseMatching = (raw: unknown, i: number) => {
  const fields = object.safeParse(raw).data;
  const name = typeof fields?.section === 'string' && fields.section.trim() ? fields.section.trim() : `第${i + 1}组连线`;
  const options = Array.isArray(fields?.options) ? fields.options : [];
  const rows = Array.isArray(fields?.rows) ? fields.rows : [];
  const choices = eachReadable(options, MAX_MATCH_OPTIONS, option => optionText.safeParse(option).data, (_, n) => `${name}第${n}个选项`);
  const parsed = eachReadable(rows, MAX_GRADE_ROWS, row => choices.good.length ? matchingRow.safeParse(row).data : undefined,
    (row, n) => name + gradeLabel(row, n));
  const omitted = [...parsed.omitted, ...choices.omitted];
  if (!parsed.good.length) return { matching: [], omitted: omitted.length ? omitted : [name] };
  return { matching: [{ section: name, options: choices.good, rows: parsed.good }], omitted };
};

const matchingOf = (value: unknown) => {
  if (value === undefined) return {};
  if (!Array.isArray(value)) return { matching: [], omitted: ['连线题'] };
  const sections = value.map(parseMatching);
  return { matching: sections.flatMap(s => s.matching), omitted: sections.flatMap(s => s.omitted) };
};

// A right column in the wrong shape is named, and the graded questions stay.
const rightColumn = (value: unknown, questions: boolean): { rightOptions?: string[]; lost: string[] } => {
  if (value === undefined || value === null) return { lost: [] };
  const read = z.array(optionText).safeParse(value);
  return read.success ? { rightOptions: read.data, lost: [] } : { lost: questions ? ['右边的选项'] : [] };
};

// Without the figures flag (the default) any figure field a model sends is ignored.
const withoutFigure = <T extends { figure?: unknown }>({ figure: _figure, ...rest }: T): Omit<T, 'figure'> => rest;
export const parseGradeValue = (value: unknown, figures: boolean): GradeReply => {
  const { matching: rawMatching, items: rawItems, skipped, points: rawPoints, rightOptions: rawRight, ...sheet } = gradeReply.parse(withQuestionList(value, 'items'));
  const { matching, omitted: missingMatches = [] } = matchingOf(rawMatching);
  const items = eachReadable(rawItems, MAX_GRADE_ROWS, readableItem, gradeLabel);
  const { rightOptions, lost } = rightColumn(rawRight, rawItems.length > 0 || Boolean(matching?.length));
  const omitted = [...items.omitted, ...missingMatches, ...lost];
  const points = repairPoints(rawPoints, () => {});
  return { ...sheet, skipped: [...skipped, ...omitted], ...(omitted.length ? { omitted } : {}),
    ...(points.length ? { points } : {}), ...(matching ? { matching } : {}), ...(rightOptions ? { rightOptions } : {}), items: figures ? items.good : items.good.map(withoutFigure) };
};

export const parseGrade = (raw: string, figures = false): GradeReply => parseGradeValue(extractJson(raw), figures);

const practiceReply = z.object({ tip: z.unknown().optional(), items: z.array(z.record(z.string(), z.unknown())) });

export type PracticeReply = { items: PracticeItem[]; tip: Tip | null };
export const parsePractice = (raw: string, limit = 6): PracticeReply => {
  const r = practiceReply.parse(extractJson(raw));
  const items = r.items
    .map(({ knowledgeId: _id, topic: _topic, ...x }) => fixItem({ ...x, level: Number(x.level) || 0 } as Parameters<typeof fixItem>[0]))
    .filter((x): x is PracticeItem => x !== null)
    .slice(0, limit);
  return { items, tip: cleanTip(r.tip) };
};

const regradeReply = z.object({
  items: z.array(z.object({ i: z.coerce.number().optional().catch(undefined), n: z.coerce.number(), is_correct: bool, correct_answer: text, error_type: errorType })),
});
export type RegradeResult = z.infer<typeof regradeReply>['items'][number];
export const parseRegrade = (raw: string): RegradeResult[] => regradeReply.parse(extractJson(raw)).items;

const explainReply = z.object({
  items: z.array(z.object({ i: z.coerce.number().optional().catch(undefined), explain_zh: optText, explain_en: optText, hint_zh: optText, hint_en: optText })),
});
export type ExplainResult = z.infer<typeof explainReply>['items'][number];
export const parseExplain = (raw: string): ExplainResult[] => explainReply.parse(extractJson(raw)).items;
