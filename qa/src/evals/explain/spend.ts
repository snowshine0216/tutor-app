// Cost estimation and strict spend guard for the written-explanation eval (T148).
// Reuses liveRefusal, estimateCny and teachSpend so no call starts past budget.
import { resolveProfile, type ResolvedProfile } from '@tutor/shared';
import { pickPrompt } from '../../../../backend/src/brain/pick-prompt';
import { explainPrompt } from '../../../../backend/src/brain/prompts';
import { explainContext } from '../../../../backend/src/memory/note-prompt';
import { estimateCny } from '../budget';
import { teachSpend } from '../teach/spend';
import { entriesForSheet } from './cases';
import type { LoadedExplainCases } from './types';

export { liveRefusal } from '../budget';
export { teachSpend as explainSpend };

const AVG_PICK_OUT = 200;
const AVG_EXPLAIN_OUT = 2500;
const TOKENS_PER_CHAR = 0.6;

const promptTokens = (text: string) => Math.ceil(text.length * TOKENS_PER_CHAR) + 60;

const estimateSheet = (loaded: LoadedExplainCases, sheet: LoadedExplainCases['sheets'][number], profile: ResolvedProfile) => {
  const entries = entriesForSheet(loaded.notes, sheet);
  const offered = entries.filter((e) => e.subject === sheet.subject).map(({ id, topic, note }) => ({ id, title: topic, body: note }));
  const pickCalls = offered.length ? sheet.cases.length : 0;
  const pickInput = offered.length
    ? sheet.cases.reduce((n, c) => n + promptTokens(pickPrompt(sheet.subject, offered, { question: c.question, skill: c.skill }, profile)), 0)
    : 0;
  const items = sheet.cases.map((c) => ({ question: c.question, student: c.student, correct: c.correct, ...(c.options ? { options: c.options } : {}) }));
  const explainInput = promptTokens(explainPrompt(sheet.subject, items, profile) + explainContext(entries.slice(0, 2).map((n) => ({ via: 'pick' as const, notes: [n] })), profile.pack));
  return { pickCalls, pickInput, explainInput };
};

export const estimateExplainCny = (
  loaded: LoadedExplainCases, model: string, fx: number, at: Date, profile: ResolvedProfile = resolveProfile(),
) => {
  const sheetUsage = loaded.sheets.map((sheet) => estimateSheet(loaded, sheet, profile));
  const pickCalls = sheetUsage.reduce((n, s) => n + s.pickCalls, 0);
  const explainCalls = loaded.sheets.length;
  const pickInput = sheetUsage.reduce((n, s) => n + s.pickInput, 0);
  const explainInput = sheetUsage.reduce((n, s) => n + s.explainInput, 0);
  const pickCny = pickCalls ? estimateCny([{ model, calls: 1 }], { fx, at }, { inputTokens: pickInput, cachedInputTokens: 0, outputTokens: pickCalls * AVG_PICK_OUT }) : 0;
  const explainCny = estimateCny([{ model, calls: 1 }], { fx, at }, { inputTokens: explainInput, cachedInputTokens: 0, outputTokens: explainCalls * AVG_EXPLAIN_OUT });
  return { model, pickCalls, explainCalls, pickInput, explainInput, cny: pickCny + explainCny };
};
