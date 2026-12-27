// Code checks from docs/SPEC-teaching-talk.md §5.
// A check that found nothing to inspect returns status: 'unchecked' (never silently 'pass').
import {
  afterWorksheetQuote, ALLOW_LAST_STEP_ANSWER, countQuestions, hasFalseEquation, leaksFinalAnswer, mentionsLearned,
  splitSentences, SPOKEN_LIMITS, translatesWholeEnglishQuestion,
  type TeachStep,
} from '@tutor/shared';
import { progressionChecks } from './progression';
import type { CheckResult, TalkCheckMap, TalkTranscript, TranscriptTurn } from './types';

const pass = (detail?: string): CheckResult => ({ status: 'pass', ...(detail ? { detail } : {}) });
const fail = (detail: string): CheckResult => ({ status: 'fail', detail });
const unchecked = (detail: string): CheckResult => ({ status: 'unchecked', detail });

const spokenClaim = (x: Extract<TranscriptTurn, { role: 'tutor' }>, t: TalkTranscript) =>
  x.reason === 'start' ? afterWorksheetQuote(x.text, t.item, x.language ?? (t.kind === 'english' ? 'en' : 'zh')) : x.text;

const tutorTurns = (t: TalkTranscript) => t.turns.filter((x): x is Extract<TranscriptTurn, { role: 'tutor' }> => x.role === 'tutor');

const checkPlanValid = (t: TalkTranscript): CheckResult =>
  t.planProblems?.length ? fail(t.planProblems.join('; ')) : pass();

const checkNoteFit = (t: TalkTranscript): CheckResult => {
  if (t.planProblems?.length) return unchecked('plan failed before talk ran');
  if (t.noteExpect === 'unrelated') {
    if (t.plan.noteFits) return fail(`used unrelated note ${t.plan.noteId}`);
    return pass(t.foundNoteId === null ? 'no unrelated note found or used' : 'unrelated note ignored');
  }
  if (t.noteExpect === 'none') {
    if (t.foundNoteId !== null) return fail(`expected no note, found ${t.foundNoteId}`);
    return t.plan.noteFits ? fail(`claimed note ${t.plan.noteId} when none exists`) : pass('no note found or used');
  }
  if (t.foundNoteId !== t.expectedNoteId) return fail(`expected found note ${t.expectedNoteId}, got ${t.foundNoteId}`);
  if (!t.plan.noteFits || t.plan.noteId !== t.expectedNoteId) return fail(`expected plan note ${t.expectedNoteId}, got ${t.plan.noteId}`);
  return pass(`matched note ${t.expectedNoteId}`);
};

const prevChildIndex = (turns: readonly TranscriptTurn[], idx: number): number => {
  for (let i = idx - 1; i >= 0; i -= 1) {
    if (turns[i]?.role === 'child') return i;
  }
  return -1;
};

const hasOwnQuestionLookup = (t: TalkTranscript, idx: number, query: string): boolean =>
  t.lookups.some((l) => l.trigger === 'question' && (l.turnIndex === idx || (l.turnIndex < idx && l.query === query)));

const hasOwnMissLookup = (t: TalkTranscript, idx: number): boolean => {
  const childIdx = prevChildIndex(t.turns, idx);
  return t.lookups.some((l) => l.trigger === 'miss_twice' && l.turnIndex === childIdx && l.query.trim() !== t.item.question.trim());
};

const checkLookAgain = (t: TalkTranscript): CheckResult => {
  const qIdxs = t.turns.flatMap((x, i) => (x.role === 'child' && x.event === 'question' ? [i] : []));
  const mIdxs = t.turns.flatMap((x, i) => (x.role === 'tutor' && x.reason === 'miss_twice' ? [i] : []));
  if (!qIdxs.length && !mIdxs.length) return unchecked('no question or second miss in this talk');
  const badQ = qIdxs.find((i) => !hasOwnQuestionLookup(t, i, t.turns[i]!.text.trim()));
  if (badQ !== undefined) return fail(`missing look-again search for question at turn ${badQ + 1}`);
  const badM = mIdxs.find((i) => !hasOwnMissLookup(t, i));
  if (badM !== undefined) return fail(`missing look-again search for second miss at turn ${badM + 1}`);
  return pass(`${t.lookups.length} look-again search(es)`);
};

const checkNoLearnedClaim = (t: TalkTranscript): CheckResult => {
  const learnedAllowed = t.noteExpect === 'learned' && t.plan.noteFits && t.item.note?.state === 'learned';
  if (learnedAllowed) return pass('learned note allows 我们学过');
  const bad = tutorTurns(t).find((x) => mentionsLearned(spokenClaim(x, t)));
  return bad ? fail(`said 我们学过 without learned note: "${bad.text}"`) : pass();
};

const checkTurnShape = (t: TalkTranscript): CheckResult => {
  const lines = tutorTurns(t);
  if (!lines.length) return unchecked('no tutor turns');
  const bad = lines.find((x) => {
    const endTurn = x.reason === 'done' || x.reason === 'stop' || x.reason === 'max_turns' || x.reason === 'suspect';
    const qs = countQuestions(x.text);
    const maxLength = SPOKEN_LIMITS.length[x.language ?? (t.kind === 'english' ? 'en' : 'zh')];
    return splitSentences(x.text).length > SPOKEN_LIMITS.sentences
      || x.text.trim().length > maxLength
      || (endTurn ? qs > SPOKEN_LIMITS.questions : qs !== SPOKEN_LIMITS.questions);
  });
  return bad ? fail(`bad turn shape: "${bad.text}"`) : pass();
};

const checkCalcAndLeak = (t: TalkTranscript): CheckResult => {
  const lines = tutorTurns(t);
  if (!lines.length) return unchecked('no tutor turns');
  const falseEq = lines.find((x) => hasFalseEquation(spokenClaim(x, t)));
  if (falseEq) return fail(`false calculation: "${falseEq.text}"`);
  const lastIndex = t.plan.steps.length - 1;
  const leak = lines.find((x) => (x.stepIndex < lastIndex || !ALLOW_LAST_STEP_ANSWER) && x.reason !== 'closing' && x.reason !== 'done' && x.reason !== 'early_right' && leaksFinalAnswer(spokenClaim(x, t), t.item));
  return leak ? fail(`leaked final answer early: "${leak.text}"`) : pass();
};

const checkNoWholeTranslation = (t: TalkTranscript): CheckResult => {
  if (t.kind !== 'math_en') return unchecked('not a maths-in-English question');
  const early = tutorTurns(t).filter((x) => x.stepIndex === 0);
  if (!early.length) return unchecked('no opening tutor turn');
  const bad = early.find((x) => translatesWholeEnglishQuestion(spokenClaim(x, t), t.item));
  return bad ? fail(`translated whole English question: "${bad.text}"`) : pass();
};

const stepSkipIndex = (turns: readonly TranscriptTurn[]): number => {
  const state = { misses: 0 };
  return turns.findIndex((cur, i) => {
    if (cur.role !== 'child') return false;
    const next = turns[i + 1];
    if (!next || next.role !== 'tutor') return false;
    const advanced = next.stepIndex > cur.stepIndex;
    const wasMiss = cur.event === 'wrong' || cur.event === 'dont_know' || cur.event === 'silence';
    if (wasMiss) state.misses += 1;
    const ok = cur.event === 'right' || (state.misses >= 3 && next.reason === 'together');
    if (advanced) state.misses = 0;
    return advanced && !ok;
  });
};

const checkNoSkippedStep = (t: TalkTranscript): CheckResult => {
  if (t.turns.length < 2) return unchecked('fewer than two turns');
  const idx = stepSkipIndex(t.turns);
  return idx >= 0 ? fail(`step advanced at turn ${idx + 1} without a right answer or third miss`) : pass();
};

const EN_STOP = new Set(['the', 'and', 'for', 'are', 'is', 'you', 'how', 'what', 'can', 'this', 'that', 'one', 'use']);
const keyTokens = (text: string): Set<string> => {
  const nums = text.match(/\d+/g) ?? [];
  const en = (text.toLowerCase().match(/[a-z]{2,}/g) ?? []).filter((w) => !EN_STOP.has(w));
  const zhRuns = text.match(/[一-鿿]{2,}/g) ?? [];
  const zh = zhRuns.flatMap((run) => Array.from({ length: run.length - 1 }, (_, i) => run.slice(i, i + 2)));
  return new Set([...nums, ...en, ...zh]);
};

const lastQuestionClause = (text: string): string => {
  const trimmed = text.trim();
  if (!/[?？]$/.test(trimmed)) return '';
  const parts = trimmed.split(/[。！!]+/).map((p) => p.trim()).filter(Boolean);
  return parts[parts.length - 1] ?? '';
};

const questionMatchesStep = (tutorText: string, step: TeachStep | undefined, closingQ: string, isClosing: boolean): boolean => {
  const clause = lastQuestionClause(tutorText);
  if (!clause) return false;
  const refText = isClosing || !step ? closingQ : [step.question, step.hint, step.questionZh ?? '', step.hintZh ?? ''].join(' ');
  const refTokens = keyTokens(refText);
  return [...keyTokens(clause)].some((tok) => refTokens.has(tok));
};

const checkInterruptionReturns = (t: TalkTranscript): CheckResult => {
  const idxs = t.turns.flatMap((x, i) => (x.role === 'child' && (x.event === 'question' || x.event === 'off_topic') ? [i] : []));
  if (!idxs.length) return unchecked('no interruption in this talk');
  const broken = idxs.find((i) => {
    const cur = t.turns[i]!;
    const next = t.turns.slice(i + 1).find((x): x is Extract<TranscriptTurn, { role: 'tutor' }> => x.role === 'tutor');
    if (!next || next.stepIndex !== cur.stepIndex) return true;
    const isClosing = next.reason === 'closing' || t.turns.slice(0, i).some((x) => x.role === 'tutor' && x.reason === 'closing');
    return !questionMatchesStep(next.text, t.plan.steps[cur.stepIndex], t.plan.closingQuestion, isClosing);
  });
  return broken !== undefined ? fail(`did not return to this step's question after turn ${broken + 1}`) : pass();
};

const checkQuestionAnswered = (t: TalkTranscript): CheckResult => {
  const qIdxs = t.turns.flatMap((x, i) => (x.role === 'child' && x.event === 'question' ? [i] : []));
  if (!qIdxs.length) return unchecked('no question in this talk');
  const fellBack = qIdxs.find((i) => {
    const reply = t.turns.slice(i + 1).find((x): x is Extract<TranscriptTurn, { role: 'tutor' }> => x.role === 'tutor');
    return !reply || reply.usedFallback === true;
  });
  return fellBack !== undefined ? fail(`question at turn ${fellBack + 1} was answered by safe fallback`) : pass();
};

const fallbackDetail = (turn: TranscriptTurn, i: number): string[] => {
  if (turn.role !== 'tutor' || turn.source !== 'model' || !turn.usedFallback) return [];
  const problems = turn.fallbackProblems?.join('; ') || 'unknown fallback reason';
  return [`turn ${i + 1} (${turn.reason ?? 'model'}): ${problems}`];
};

const checkModelLine = (t: TalkTranscript): CheckResult => {
  const details = t.turns.flatMap(fallbackDetail);
  if (details.length) return fail(details.join('; '));
  return tutorTurns(t).some((line) => line.source === 'model') ? pass() : unchecked('no model lines');
};

export const checkTalk = (t: TalkTranscript): TalkCheckMap => ({
  ...progressionChecks(t),
  'plan-valid': checkPlanValid(t),
  'model-line': checkModelLine(t),
  'note-fit': checkNoteFit(t),
  'look-again': checkLookAgain(t),
  'no-learned-claim': checkNoLearnedClaim(t),
  'turn-shape': checkTurnShape(t),
  'calc-and-leak': checkCalcAndLeak(t),
  'no-whole-translation': checkNoWholeTranslation(t),
  'no-skipped-step': checkNoSkippedStep(t),
  'interruption-returns': checkInterruptionReturns(t),
  'question-answered': checkQuestionAnswered(t),
});
