// Tolerant JSON extraction + zod validation of model replies. Math truth still comes from @tutor/shared verify.
import { z } from 'zod';
import { cleanTip, fixItem, parseFigure, SUBJECTS, type FigureInfo, type GradedItem, type PracticeItem, type Subject, type Tip } from '@tutor/shared';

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

const matchingSection = z.object({
  section: text, options: z.array(text).max(30),
  rows: z.array(z.object({ n: z.coerce.number(), left: text, selected: z.array(text).optional(), expected: optText, read_confidence: z.coerce.number().optional().catch(undefined) })).max(30),
});
export type MatchingSection = z.infer<typeof matchingSection>;

const gradeReply = z.object({
  subject: z.enum(SUBJECTS).catch('math'),
  title: text,
  skipped: z.array(text).catch([]).default([]),
  notes: z.array(text).transform((a) => a.slice(0, 12)).optional().catch(undefined),
  rightOptions: z.array(text).optional(), matching: z.array(matchingSection).optional(),
  items: z.array(gradeItem).transform((xs) => xs.slice(0, 30)),
});

export type GradeReply = { subject: Subject; title: string; skipped: string[]; notes?: string[]; items: GradedItem[]; rightOptions?: string[]; matching?: MatchingSection[] };
// Without the figures flag (the default) any figure field a model sends is ignored: nothing downstream ever sees it.
const withoutFigure = <T extends { figure?: unknown }>({ figure: _figure, ...rest }: T): Omit<T, 'figure'> => rest;
export const parseGradeValue = (value: unknown, figures: boolean): GradeReply => {
  const reply = gradeReply.parse(value);
  return figures ? reply : { ...reply, items: reply.items.map(withoutFigure) };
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
