// Pure checks for each written explanation (T148, docs/SPEC-explain-eval.md §4).
// Only checks 1-4 (note-pick, calc-or-empty, learned-claim, hint-leak) can fail the eval.
import { exampleTrue, hintGivesAnswer, withoutAnswerHints, type Entry } from '@tutor/shared';
import type { Explanation } from '../../../../backend/src/brain/explain';
import { checkExplain, sentencesOf } from '../explain';
import type { CheckedExplainCase, CheckStatus, ExplainCaseDef, RemovedHint, StyleFinding } from './types';

const LEARNED_CLAIM = /我们学过|we\s+learned/i;
const HAN = /\p{Script=Han}/u;
const STYLE_IGNORED = new Set(['equation', 'hint-answer', 'missing', 'unparsed']);

const checkNotePick = (item: ExplainCaseDef, foundIds: readonly number[]): CheckStatus => {
  if (item.expectedNoteId !== null) {
    return foundIds.includes(item.expectedNoteId)
      ? { ok: true }
      : { ok: false, detail: `expected note ${item.expectedNoteId}, got [${foundIds.join(', ')}]` };
  }
  return foundIds.length === 0
    ? { ok: true }
    : { ok: false, detail: `expected no note (${item.noteExpect}), got [${foundIds.join(', ')}]` };
};

const checkCalcOrEmpty = (explainZh: string, texts: readonly string[]): CheckStatus => {
  if (!explainZh.trim()) return { ok: false, detail: 'no explanation' };
  const bad = texts.flatMap(sentencesOf).find((s) => !exampleTrue(s));
  return bad ? { ok: false, detail: `false calculation: "${bad}"` } : { ok: true };
};

const checkLearnedClaim = (text: string, states: readonly Entry['state'][]): CheckStatus => {
  const claimed = LEARNED_CLAIM.test(text);
  if (!claimed || states.includes('learned')) return { ok: true };
  return { ok: false, detail: 'claims prior learning without a learned note' };
};

const hintStillLeaks = (hint: string, item: ExplainCaseDef): boolean => {
  if (!hint.trim()) return false;
  if (hintGivesAnswer(hint, { answer: item.correct, q_zh: item.question, q_en: item.question })) return true;
  if (!HAN.test(item.correct)) return false;
  return hint.replace(/\s/g, '').includes(item.correct.replace(/\s/g, ''));
};

const cleanItemHints = (item: ExplainCaseDef, exp: Explanation) => {
  const cleaned = withoutAnswerHints({
    answer: item.correct, q_zh: item.question, q_en: item.question,
    hint_zh: exp.hint_zh, hint_en: exp.hint_en,
  });
  const removed: RemovedHint[] = [
    ...(exp.hint_zh?.trim() && !cleaned.hint_zh ? [{ field: 'hint_zh' as const, text: exp.hint_zh, reason: 'hint gives the answer' }] : []),
    ...(exp.hint_en?.trim() && !cleaned.hint_en ? [{ field: 'hint_en' as const, text: exp.hint_en, reason: 'hint gives the answer' }] : []),
  ];
  return { keptZh: cleaned.hint_zh ?? '', keptEn: cleaned.hint_en ?? '', removed };
};

const checkPostCleanupHint = (item: ExplainCaseDef, keptZh: string, keptEn: string): CheckStatus => {
  const leaked = [keptZh, keptEn].find((h) => hintStillLeaks(h, item));
  return leaked ? { ok: false, detail: `hint still leaks answer "${item.correct}": "${leaked}"` } : { ok: true };
};

const mathStyleFindings = (item: ExplainCaseDef, explainZh: string, hintZh: string): StyleFinding[] => {
  if (item.subject !== 'math') return [];
  const raw = JSON.stringify({ items: [{ i: 0, explain_zh: explainZh, hint_zh: hintZh }] });
  const input = { question: item.question, student: item.student, correct: item.correct };
  return checkExplain({ subject: 'math', items: [input] }, raw).findings
    .filter((f) => !STYLE_IGNORED.has(f.check) && !(item.telling && f.check === 'make-ten'))
    .map(({ check, detail }) => ({ check, detail }));
};

export type CheckCaseInput = {
  item: ExplainCaseDef;
  sheetId: string;
  chosen: readonly Entry[];
  exp: Explanation;
};

const runFailChecks = (item: ExplainCaseDef, chosen: readonly Entry[], explainZh: string, explainEn: string, keptZh: string, keptEn: string) => ({
  'note-pick': checkNotePick(item, chosen.map((n) => n.id)),
  'calc-or-empty': checkCalcOrEmpty(explainZh, [explainZh, explainEn, keptZh, keptEn]),
  'learned-claim': checkLearnedClaim(`${explainZh} ${explainEn}`, chosen.map((n) => n.state)),
  'hint-leak': checkPostCleanupHint(item, keptZh, keptEn),
});

export const checkExplainCase = ({ item, sheetId, chosen, exp }: CheckCaseInput): CheckedExplainCase => {
  const [explainZh, explainEn, hintZh, hintEn] = [exp.explain_zh ?? '', exp.explain_en ?? '', exp.hint_zh ?? '', exp.hint_en ?? ''];
  const { keptZh, keptEn, removed } = cleanItemHints(item, exp);
  const bothExplain = `${explainZh} ${explainEn}`;
  return {
    item, sheetId,
    foundNoteIds: chosen.map((n) => n.id), foundNoteStates: chosen.map((n) => n.state), foundNoteTopics: chosen.map((n) => n.topic),
    explain_zh: explainZh, explain_en: explainEn, hint_zh: hintZh, hint_en: hintEn, keptHintZh: keptZh, keptHintEn: keptEn,
    checks: runFailChecks(item, chosen, explainZh, explainEn, keptZh, keptEn),
    noteSignFound: item.noteSign ? bothExplain.includes(item.noteSign) : null,
    styleFindings: mathStyleFindings(item, explainZh, keptZh),
    removedHints: removed,
  };
};
