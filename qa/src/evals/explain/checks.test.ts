import { describe, expect, it } from 'vitest';
import { DEFAULT_KNOWLEDGE_TERM, type Entry } from '@tutor/shared';
import { checkExplainCase } from './checks';
import { explainExitProblems } from './limits';
import type { ExplainCaseDef } from './types';

const mathCase: ExplainCaseDef = {
  id: 'mz1', kind: 'math_zh', subject: 'math', question: '13 - 8 = □', student: '6', correct: '5',
  skill: '20以内的退位减法', check: { kind: 'arith', expr: '13-8' }, noteExpect: 'learned',
  expectedNoteId: 1, mistake: '算多 1', noteSign: '平十', telling: true,
};
const learnedNote: Entry = {
  id: 1, subject: 'math', topic: '平十法', state: 'learned',
  note: '先减到 10', pitfalls: '', learnedOn: '', grade: '一年级', semester: '上半学期', term: DEFAULT_KNOWLEDGE_TERM, updated: 0,
};
const reviewNote: Entry = { ...learnedNote, id: 2, state: 'review' };
const goodExp = {
  explain_zh: '你写的 6 多了 1 个。我们用平十法。13 先减 3 是 10。10 再减 5 是 5。答案是 5。你真棒！',
  hint_zh: '13 先减几能变成 10？',
};

const zhCase: ExplainCaseDef = {
  id: 'zh2', kind: 'chinese', subject: 'chinese', question: '“河”字的偏旁是（ ）。', student: '口字旁',
  correct: '三点水', skill: '偏旁部首', check: { kind: 'none' }, noteExpect: 'none',
  expectedNoteId: null, mistake: '选错偏旁', noteSign: null, telling: false,
};

describe('explain checks (CHECK)', () => {
  it('check 1 (note-pick): passes expected note, fails missing or unrelated, allows at most 2 of 20', { meta: { guards: ['R374.8'] } }, () => {
    const pass = checkExplainCase({ item: mathCase, sheetId: 's1', chosen: [learnedNote], exp: goodExp });
    expect(pass.checks['note-pick'].ok).toBe(true);
    const miss = checkExplainCase({ item: mathCase, sheetId: 's1', chosen: [], exp: goodExp });
    expect(miss.checks['note-pick'].ok).toBe(false);
    const noneCase: ExplainCaseDef = { ...mathCase, id: 'u1', noteExpect: 'unrelated', expectedNoteId: null, unrelatedNoteIds: [9], noteSign: null, telling: false };
    const pickedWrong = checkExplainCase({ item: noneCase, sheetId: 's1', chosen: [learnedNote], exp: goodExp });
    expect(pickedWrong.checks['note-pick'].ok).toBe(false);
    expect(explainExitProblems([miss, miss, ...Array.from({ length: 18 }, () => pass)])).toEqual([]);
    expect(explainExitProblems([miss, miss, miss, ...Array.from({ length: 17 }, () => pass)])).toHaveLength(1);
  });

  it('check 2 (calc-or-empty): passes true math, fails false equation or empty explanation', { meta: { guards: ['R374.9'] } }, () => {
    expect(checkExplainCase({ item: mathCase, sheetId: 's1', chosen: [learnedNote], exp: goodExp }).checks['calc-or-empty'].ok).toBe(true);
    const badEq = checkExplainCase({ item: mathCase, sheetId: 's1', chosen: [learnedNote], exp: { ...goodExp, explain_zh: '13 - 8 = 6。不对，再算。' } });
    expect(badEq.checks['calc-or-empty'].ok).toBe(false);
    const empty = checkExplainCase({ item: mathCase, sheetId: 's1', chosen: [learnedNote], exp: { hint_zh: '想一想？' } });
    expect(empty.checks['calc-or-empty'].ok).toBe(false);
    expect(explainExitProblems([badEq])).toHaveLength(1);
    expect(explainExitProblems([empty])).toHaveLength(1);
  });

  it('check 3 (learned-claim): passes with learned note, fails 我们学过 / we learned without one', { meta: { guards: ['R374.10'] } }, () => {
    const claimZh = { ...goodExp, explain_zh: '我们学过平十法。13 先减 3 是 10。10 再减 5 是 5。答案是 5。' };
    const claimEn = { ...goodExp, explain_en: 'We learned this method before.' };
    expect(checkExplainCase({ item: mathCase, sheetId: 's1', chosen: [learnedNote], exp: claimZh }).checks['learned-claim'].ok).toBe(true);
    expect(checkExplainCase({ item: mathCase, sheetId: 's1', chosen: [reviewNote], exp: claimZh }).checks['learned-claim'].ok).toBe(false);
    expect(checkExplainCase({ item: mathCase, sheetId: 's1', chosen: [], exp: claimEn }).checks['learned-claim'].ok).toBe(false);
    expect(explainExitProblems([checkExplainCase({ item: mathCase, sheetId: 's1', chosen: [reviewNote], exp: claimZh })])).toHaveLength(1);
  });

  it('check 4 (hint-leak) and check 7 (removed-hints): cleans numeric leak, fails post-cleanup leak', { meta: { guards: ['R374.11'] } }, () => {
    const sent = { ...goodExp, hint_zh: '答案是 5。' };
    const cleaned = checkExplainCase({ item: mathCase, sheetId: 's1', chosen: [learnedNote], exp: { explain_zh: goodExp.explain_zh }, sent });
    expect(cleaned.checks['hint-leak'].ok).toBe(true);
    expect(cleaned.keptHintZh).toBe('');
    expect(cleaned.removedHints).toEqual([{ field: 'hint_zh', text: '答案是 5。', reason: 'hint gives the answer' }]);

    // The eval never cleans by itself: a leak the app lets through fails.
    const through = checkExplainCase({ item: mathCase, sheetId: 's1', chosen: [learnedNote], exp: sent, sent });
    expect(through.checks['hint-leak'].ok).toBe(false);
    expect(through.removedHints).toEqual([]);

    const leaked = checkExplainCase({ item: zhCase, sheetId: 's5', chosen: [], exp: { explain_zh: '河和水有关，所以是三点水。', hint_zh: '偏旁就是三点水哦。' } });
    expect(leaked.checks['hint-leak'].ok).toBe(false);
    expect(explainExitProblems([leaked])).toHaveLength(1);
  });

  it('checks 5 and 6 (note-sign and explain-style) inform without failing alone, and telling notes skip make-ten', { meta: { guards: ['R374.12'] } }, () => {
    const doubleCase: ExplainCaseDef = { ...mathCase, id: 'mz3', question: '6 + 7 = □', student: '', correct: '13', check: { kind: 'arith', expr: '6+7' }, noteSign: '双胞胎', telling: true };
    const nonTelling: ExplainCaseDef = { ...doubleCase, telling: false, noteSign: '凑十' };
    const noSignNoTen = { explain_zh: '6 加 6 是 12，再加 1 是 13。' };
    const rTell = checkExplainCase({ item: doubleCase, sheetId: 's1', chosen: [learnedNote], exp: noSignNoTen });
    expect(rTell.noteSignFound).toBe(false);
    expect(rTell.styleFindings.some((f) => f.check === 'make-ten')).toBe(false);
    expect(rTell.styleFindings.some((f) => f.check === 'sentences')).toBe(true);
    expect(explainExitProblems([rTell])).toEqual([]);

    const rPlain = checkExplainCase({ item: nonTelling, sheetId: 's1', chosen: [learnedNote], exp: noSignNoTen });
    expect(rPlain.styleFindings.some((f) => f.check === 'make-ten')).toBe(true);
    expect(explainExitProblems([rPlain])).toEqual([]);
  });
});
