import { buildEnglishFillSpec, keepKeyWords, MAX_KEY_WORDS, meaningParts, optionIndex, plausible, READ_PAGE_LIMIT, truthOf, type Lesson, type LessonQuestion, type ReadingAnswerSpec, type Subject } from '@tutor/shared';
import { z } from 'zod';
import { mathSubject } from './math-reading';
import { extractJson, figureField, subjectField } from './parse';
import { fieldsOf, repairPoints, repairTeaching, withQuestionList } from './reading-fields';
import type { ReportPhotoReply } from './photo-call';
import { withoutTrailingChoices } from './trailing-choices';

const line = (max: number) => z.string().trim().min(1).max(max);
const PAGE_LIMIT = READ_PAGE_LIMIT;

// D66: arith / compare let the calculator set a maths answer; anything else is checked as text.
const check = z.union([
  z.object({ kind: z.literal('arith'), expr: z.coerce.string() }),
  z.object({ kind: z.literal('compare'), left: z.coerce.string(), right: z.coerce.string() }),
  z.object({ kind: z.literal('none') }),
]).catch({ kind: 'none' });
// D71: what she has to do. Only choose keeps a printed-option key; match / fill / many are explained, never marked.
const KINDS = ['choose', 'match', 'fill', 'many', 'other'] as const;
// "19." and "19" are one question number: the printed dot is dropped where a label is read.
const bareLabel = (value: string | number) => String(value).replace(/[\s.．、:：]+$/, '');
const label = z.union([z.string(), z.number()]).transform(bareLabel).pipe(line(12));
const numbering = z.object({
  n: z.coerce.number().int().positive().optional().catch(undefined),
  label: label.optional().catch(undefined),
});
const question = numbering.extend({
  sentence: line(400), meaning: line(400), prompt: line(100),
  kind: z.enum(KINDS).catch('other').default('other'),
  keywords: z.array(z.object({ word: line(60), meaning: line(100) })).max(MAX_KEY_WORDS).default([]),
  parts: z.unknown().optional(),
  options: z.array(line(180)).max(30).default([]),
  answer: z.preprocess((v) => (typeof v === 'string' || typeof v === 'number' ? String(v) : ''), z.string().trim().max(180)).catch(''), // no key, never a failed read
  accepted: z.array(z.string().trim().min(1).max(120)).max(8).catch([]).default([]),
  evidence: z.string().trim().max(240).optional().catch(undefined),
  check: check.default({ kind: 'none' }),
  figure: figureField,
}).refine(q => !(q.kind === 'match' || /match the word|连线|连一连/i.test(q.sentence)) || q.options.length > 0);

const isBlank = (v: unknown) => v === null || (typeof v === 'string' && !bareLabel(v).trim());
const withoutBlanks = (labels?: unknown[] | null) => labels?.filter(v => !isBlank(v));

const page = z.object({
  subject: subjectField, visibleLabels: z.array(z.unknown()).nullish().transform(withoutBlanks).pipe(z.array(label).optional()),
  questions: z.array(z.unknown()), points: z.unknown().optional(),
});

type Check = z.infer<typeof check>;
type Kind = typeof KINDS[number];
// unsureAnswer: what the photo call answered when that is not sure enough to mark with. It only keeps the answer from being told.
export type KeyedQuestion = LessonQuestion & { answer: string; unsureAnswer?: string; check: Check; kind?: Kind; answerSpec?: ReadingAnswerSpec };
// source: sha-256 of the uploaded photo bytes (server side): the stable identity of a worksheet across recognitions.
export type KeyedLesson = Omit<Lesson, 'questions'> & { questions: KeyedQuestion[]; source?: string };

// The calculator's answer wins (CLAUDE.md); plausible currently uses the default Grade 1 rule (see SPEC §2 for T152).
// Choose keeps the printed option; constrained English fills validate against printed pattern, dialogue or passage.
// Chinese fills (R76), matching, multi-part and ambiguous blanks remain unresolved with an empty key.
type Answer = { answer: string; answerSpec: ReadingAnswerSpec };
const specOf = (subject: Subject, q: ParsedQuestion): Answer => {
  const truth = truthOf(q.check);
  if (truth !== null) {
    if (!plausible(truth)) return { answer: '', answerSpec: { kind: 'unresolved' } };
    const answer = String(truth);
    if (q.check.kind === 'arith' || q.check.kind === 'compare') {
      return { answer, answerSpec: { kind: 'calc', answer, check: q.check } };
    }
    return { answer, answerSpec: { kind: 'unresolved' } };
  }
  return textAnswer(subject, q);
};

const textAnswer = (subject: Subject, q: ParsedQuestion): Answer => {
  if (q.kind === 'choose') {
    const k = optionIndex(q.answer, q.options);
    if (k >= 0) return { answer: q.options[k], answerSpec: { kind: 'choice', answer: q.options[k], options: q.options } };
  }
  if (subject === 'english' && q.kind === 'fill') {
    const spec = buildEnglishFillSpec({
      subject, kind: q.kind, sentence: q.sentence, options: q.options,
      answer: q.answer, accepted: q.accepted, evidence: q.evidence,
    });
    if (spec.kind === 'english-fill') return { answer: spec.answer, answerSpec: spec };
  }
  return { answer: '', answerSpec: { kind: 'unresolved' } };
};

export type ReadPage = Omit<KeyedLesson, 'id'>;
type ParsedQuestion = z.infer<typeof question>;

export class InventoryMismatch extends Error {
  constructor(readonly partial: ReadPage) { super('题号和题目未能一一对应，请重新识别。'); }
}

// Nothing usable came back. unread: what the reply had, unnumbered questions by their place.
export class NoReadableQuestions extends Error {
  constructor(readonly unread: string[]) { super('No readable questions'); }
}

// A one-question reply in the old flat shape is question 1.
const isFlat = (reply: Record<string, unknown>) => !('questions' in reply) && 'sentence' in reply;
const pageOf = (value: unknown) => {
  const raw = fieldsOf(value);
  if (!isFlat(raw)) return page.parse(withQuestionList(raw, 'questions'));
  const { subject, points, ...one } = raw;
  return page.parse({ subject, points, questions: [one] });
};

const explicitLabel = (value: unknown) => {
  const { label, n } = numbering.parse(fieldsOf(value));
  return label ?? (n === undefined ? undefined : String(n));
};

// The labels a reply wrote itself, read even from a reply that is malformed elsewhere.
export const namedLabels = (value: unknown): string[] => {
  const reply = fieldsOf(value);
  const { visibleLabels, questions } = isFlat(reply) ? { ...reply, questions: [reply] } : reply;
  const listed = (Array.isArray(visibleLabels) ? visibleLabels : []).flatMap(v => label.safeParse(v).data ?? []);
  const written = (Array.isArray(questions) ? questions : []).flatMap(q => explicitLabel(q) ?? []);
  return [...listed, ...missing(written, listed)];
};

const readQuestion = (value: unknown, repair: () => void) => question.safeParse(repairTeaching(fieldsOf(value), repair));

const scanLabels = (questions: unknown[], inventory?: string[]) => {
  const labels = questions.map(explicitLabel);
  const aligned = inventory && labels.length >= Math.min(PAGE_LIMIT, inventory.length)
    && labels.every((label, i) => label === undefined || label === inventory[i]);
  return labels.map((label, i) => label
    ?? (aligned && !readQuestion(questions[i], () => {}).success ? inventory[i] : undefined) ?? String(i + 1));
};

const pagePositions = (labels: string[], overflow?: string[]) => {
  if (!overflow || overflow.length <= PAGE_LIMIT) return labels.slice(0, PAGE_LIMIT).map((_, i) => i);
  const slots = Map.groupBy(labels.keys(), i => labels[i]);
  return overflow.slice(0, PAGE_LIMIT).flatMap(label => {
    const i = slots.get(label)?.shift();
    return i === undefined ? [] : [i];
  });
};

const disagrees = (inventory: string[], extracted: string[]) =>
  extracted.length < Math.min(PAGE_LIMIT, inventory.length)
  || extracted.some((label, i) => label !== inventory[i]);

// Use counts so a duplicate label never masks a different missing question.
export const missing = (inventory: string[], kept: string[]) => {
  const counts = new Map<string, number>();
  for (const label of kept) counts.set(label, (counts.get(label) ?? 0) + 1);
  return inventory.filter(label => {
    const count = counts.get(label) ?? 0;
    if (!count) return true;
    counts.set(label, count - 1);
    return false;
  });
};

// Without its choices nobody can tell the answer 2 from choice 2, so the question is explained and never marked.
const UNMARKED: Answer = { answer: '', answerSpec: { kind: 'unresolved' } };

const toQuestion = (read: ParsedQuestion, n: number, label: string, subject: Subject, figures: boolean): KeyedQuestion => {
  const q = ['choose', 'fill'].includes(read.kind) ? { ...read, sentence: withoutTrailingChoices(read.sentence, read.options) } : read;
  const { accepted: _acc, evidence: _ev, figure, parts, ...rest } = q;
  const keyed = q.kind === 'choose' && !q.options.length ? UNMARKED : specOf(subject, q);
  const unsure = keyed.answer ? '' : q.answer.trim();
  const keywords = keepKeyWords({ sentence: q.sentence, options: q.options, keywords: q.keywords, answer: keyed.answer || unsure });
  return { ...rest, ...(unsure ? { unsureAnswer: unsure } : {}), keywords, parts: meaningParts(parts, q.meaning, q.sentence, q.options), ...(figures && figure ? { figure } : {}), n, label, ...keyed };
};

const readQuestions = (values: unknown[], labels: string[], positions: number[], repair: () => void) =>
  positions.flatMap(index => {
    const parsed = readQuestion(values[index], repair);
    return parsed.success ? [{ label: labels[index], q: parsed.data }] : [];
  });

const isHonestNotesOnly = (
  pointsCount: number, questions: unknown[], visibleLabels?: string[],
) => pointsCount > 0 && questions.length === 0 && (!visibleLabels || visibleLabels.length === 0);

export const parseLessonReply = (raw: unknown, figures: boolean, report?: ReportPhotoReply): ReadPage => {
  const { visibleLabels, questions, points, subject: suggested } = pageOf(raw);
  const labels = scanLabels(questions, visibleLabels);
  const reasons = new Set<Parameters<ReportPhotoReply>[0]>();
  const repair = () => reasons.add('reading_fields');
  const readable = readQuestions(questions, labels, pagePositions(labels, visibleLabels), repair);
  const kept = readable.map(entry => entry.label);
  const absent = missing(visibleLabels ?? labels, kept);
  const skipped = [...absent, ...missing(missing(labels, kept), absent)];
  if (skipped.length) reasons.add('reading_questions_skipped');
  const subject = mathSubject(suggested, readable.map(entry => entry.q));
  const parsedPoints = repairPoints(points, repair);
  const result = { subject, points: parsedPoints, questions: readable.map(({ q, label }, i) => toQuestion(q, i + 1, label, subject, figures)),
    ...(skipped.length ? { skipped } : {}) };
  reasons.forEach(reason => report?.(reason));
  if (!readable.length && !isHonestNotesOnly(parsedPoints.length, questions, visibleLabels)) throw new NoReadableQuestions(skipped);
  if (visibleLabels && disagrees(visibleLabels, labels)) throw new InventoryMismatch(result);
  return result;
};

export const parseLesson = (raw: string, figures = false): ReadPage => parseLessonReply(extractJson(raw), figures);
