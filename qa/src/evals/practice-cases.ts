// Pure: the sources of the practice eval (T53). Replay reads what the app itself asked and got back (its usage ledger
// keeps the prompt and reply of each call; her mistakes are in them, so they stay local). Live asks for each skill and
// explains the wrong answers of the synthetic sheets, which are committed and hold no child data.
import { SKILLS, truthOf, type Subject } from '@tutor/shared';
import type { ExplainInput } from '../../../backend/src/brain/prompts';
import type { ExplainSource } from './explain';
import type { PracticeSource } from './practice';
import type { Truth } from './truth';

export type AppCase =
  | { id: string; kind: 'practice'; model: string; effort: string; practice: PracticeSource; raw: string }
  | { id: string; kind: 'explain'; model: string; effort: string; explain: ExplainSource; raw: string };
export type UsageMetaRow = { id: number; model: string; effort: string | null; purpose: string; meta: string | null };

const SUBJECT = /Subject: (math|chinese|english)\./;

export const practiceSourceOf = (prompt: string): PracticeSource | null => {
  const m = prompt.split('\n')[0].match(/^Make 6 practice questions .*Subject: (math|chinese|english)\. Skill: (.+)\.$/);
  return m ? { subject: m[1] as Subject, skill: m[2] } : null;
};

const isInput = (x: unknown): x is ExplainInput & { i?: number } =>
  !!x && typeof x === 'object' && ['question', 'student', 'correct'].every((k) => typeof (x as Record<string, unknown>)[k] === 'string');

export const explainSourceOf = (prompt: string): ExplainSource | null => {
  const subject = prompt.match(SUBJECT)?.[1] as Subject | undefined;
  const list = prompt.split('\n').find((l) => l.startsWith('['));
  if (!subject || !list || !prompt.includes('Explain each one')) return null;
  try {
    const xs: unknown = JSON.parse(list);
    return Array.isArray(xs) && xs.every(isInput) ? { subject, items: xs.map(({ i: _i, ...it }) => it) } : null;
  } catch {
    return null;
  }
};

const metaOf = (meta: string | null): { prompt?: string; reply?: string } => {
  try { return meta ? (JSON.parse(meta) as { prompt?: string; reply?: string }) : {}; } catch { return {}; }
};

const toCase = (r: UsageMetaRow): AppCase | null => {
  const { prompt, reply } = metaOf(r.meta);
  if (typeof prompt !== 'string' || typeof reply !== 'string') return null;
  const head = { id: `app-${r.id}`, model: r.model, effort: r.effort ?? '' };
  if (r.purpose === 'practice') { const p = practiceSourceOf(prompt); return p && { ...head, kind: 'practice', practice: p, raw: reply }; }
  if (r.purpose === 'explain') { const e = explainSourceOf(prompt); return e && { ...head, kind: 'explain', explain: e, raw: reply }; }
  return null;
};

/** The app's practice and explain calls; `skipped` counts older calls logged without their prompt or reply (their skill is unknown). */
export const appCases = (rows: readonly UsageMetaRow[]): { cases: AppCase[]; skipped: number } => {
  const mine = rows.filter((r) => r.purpose === 'practice' || r.purpose === 'explain');
  const cases = mine.map(toCase).filter((c): c is AppCase => c !== null);
  return { cases, skipped: mine.length - cases.length };
};

export type SkillCase = { id: string; practice: PracticeSource };
export const skillCases = (subject: Subject, skills: readonly string[], sets: number): SkillCase[] =>
  skills.flatMap((skill) => Array.from({ length: sets }, (_, k) => ({ id: `${skill}#${k + 1}`, practice: { subject, skill } })));
export const ALL_SKILLS = SKILLS;

export type ExplainCase = { id: string } & ExplainSource;
/** Per synthetic maths sheet: its wrong and blank answers, the correct answer from the calculator. */
export const syntheticExplainCases = (truths: readonly Truth[]): ExplainCase[] =>
  truths.filter((t) => t.subject === 'math').map((t) => ({
    id: t.case, subject: t.subject,
    items: t.items.filter((it) => it.mark !== 'right').flatMap((it) => {
      const truth = truthOf(it.check);
      return truth === null ? [] : [{ question: it.question, student: it.answer, correct: String(truth) }];
    }),
  })).filter((c) => c.items.length > 0);
