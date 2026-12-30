import { describe, expect, it } from 'vitest';
import { cleanExpr, equationTrue, evalExpr, normCmp, rightAnswer, toNum, truthOf, verifyItem } from './verify';
import { samePinyin } from './pinyin';
import { displayedAnswerAgrees } from './practice-question';
import { exampleTrue } from './tip';
import type { GradedItem } from './types';

const FW: Record<string, string> = {
  '.': '．', '+': '＋', '-': '－', '*': '＊', '/': '／',
  '(': '（', ')': '）', '<': '＜', '>': '＞', '=': '＝', ' ': '\u3000',
};
const toFW = (s: string) => s.replace(/[0-9A-Za-z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xFEE0))
  .replace(/[.+\-*/()<>=\s]/g, (c) => FW[c] ?? c);
const verdict = (it: GradedItem) => {
  const out = verifyItem(it);
  return { is_correct: out.is_correct, verified: out.verified, suspect: out.suspect, error_type: out.error_type, correct_answer: out.correct_answer, calcFixed: out.calcFixed };
};

const checkArithWidth = () => {
  const cases: Array<[string, string, string]> = [
    ['3+4', '7', '9'], ['9-2', '7', '6'], ['9−2', '7', '6'],
    ['3*4', '12', '10'], ['3×4', '12', '10'], ['8/2', '4', '3'], ['8÷2', '4', '3'],
    ['(12/3)*2', '8', '6'], ['8 / 2', '4', '5'], ['3.5+1.5', '5', '4'],
  ];
  for (const [expr, right, wrong] of cases) {
    for (const ans of [right, wrong, 'abc']) {
      const base = verdict({ question: '', student_answer: ans, correct_answer: right, is_correct: false, check: { kind: 'arith', expr } });
      for (const [q, a] of [[expr, ans], [expr, toFW(ans)], [toFW(expr), ans], [toFW(expr), toFW(ans)]]) {
        expect(verdict({ question: '', student_answer: a, correct_answer: right, is_correct: false, check: { kind: 'arith', expr: q } }), `${expr} / ${ans}`).toEqual(base);
      }
    }
  }
};

const checkCmpWidth = () => {
  const cases: Array<[string, string, string, string]> = [['3+4', '8', '<', '>'], ['9', '2+3', '>', '<'], ['3+4', '7', '=', '<']];
  for (const [left, right, rightAns, wrongAns] of cases) {
    for (const ans of [rightAns, wrongAns, '?']) {
      const base = verdict({ question: '', student_answer: ans, correct_answer: rightAns, is_correct: false, check: { kind: 'compare', left, right } });
      for (const [l, r, a] of [[left, right, ans], [left, right, toFW(ans)], [toFW(left), toFW(right), ans], [toFW(left), toFW(right), toFW(ans)]]) {
        expect(verdict({ question: '', student_answer: a, correct_answer: rightAns, is_correct: false, check: { kind: 'compare', left: l, right: r } }), `${left} vs ${right}`).toEqual(base);
      }
    }
  }
};

const checkEqAndReprWidth = () => {
  for (const eq of ['3+4=7', '3+4=8', 'abc=7']) {
    expect(equationTrue(toFW(eq))).toBe(equationTrue(eq));
    expect(verifyItem({ question: '', student_answer: toFW(eq), correct_answer: '', is_correct: true, check: { kind: 'equation' } }).is_correct)
      .toBe(verifyItem({ question: '', student_answer: eq, correct_answer: '', is_correct: true, check: { kind: 'equation' } }).is_correct);
  }
  const cases: Array<[string, string, string]> = [
    ['用加法算式表示14', '7+7', '7+8'], ['用减法算式表示14', '15-1', '15-2'],
    ['用“几个十和几个一”表示14', '1个十和4个一', '1个十和5个一'], ['用“□的前一个数”表示14', '15的前一个数', '16的前一个数'],
  ];
  for (const [q, okAns, badAns] of cases) {
    for (const ans of [okAns, badAns, '?']) {
      const base = verifyItem({ question: q, student_answer: ans, correct_answer: '14', is_correct: false, check: { kind: 'arith', expr: '14' } }).is_correct;
      for (const [qq, aa] of [[q, ans], [q, toFW(ans)], [toFW(q), ans], [toFW(q), toFW(ans)]]) {
        expect(verifyItem({ question: qq, student_answer: aa, correct_answer: '14', is_correct: false, check: { kind: 'arith', expr: '14' } }).is_correct, `${q} / ${ans}`).toBe(base);
      }
    }
  }
};

const checkOtherWidthHelpers = () => {
  expect([toNum('７'), toNum('－３'), toNum('−３'), toNum('３．５'), normCmp('＞'), normCmp('＝')]).toEqual([7, -3, -3, 3.5, '>', '=']);
  expect(rightAnswer({ answer: '7', check: { kind: 'arith', expr: '3+4' } }, '７')).toBe(true);
  expect(verifyItem({ question: '', student_answer: '７', correct_answer: '7', is_correct: false, options: ['A. 7', 'B. 8'] }).is_correct).toBe(true);
  expect(verifyItem({ question: '', student_answer: '７', correct_answer: '7', is_correct: false, check: { kind: 'match', expected: '7' } }).is_correct).toBe(true);
  expect([displayedAnswerAgrees('３＋４＝□', '7', evalExpr), displayedAnswerAgrees('３＋４＝□', '8', evalExpr)]).toEqual([true, false]);
  expect([exampleTrue('３＋４＝７'), exampleTrue('３＋４＝８')]).toEqual([true, false]);
};

const assertChoiceRow = ([opts, key, okAns, badAns]: [string[], string, string, string]) => {
  const baseOk = verifyItem({ question: '', student_answer: okAns, correct_answer: key, is_correct: false, options: opts }).is_correct;
  const baseBad = verifyItem({ question: '', student_answer: badAns, correct_answer: key, is_correct: true, options: opts }).is_correct;
  expect([baseOk, baseBad], `${opts.join('/')} base`).toEqual([true, false]);
  const optSets = [opts, opts.map(toFW), opts.map((o) => o.replace(')', '）').replace(/[0-9]/g, toFW))];
  for (const oSet of optSets) {
    for (const k of [key, toFW(key)]) {
      for (const a of [okAns, toFW(okAns)]) expect(verifyItem({ question: '', student_answer: a, correct_answer: k, is_correct: false, options: oSet }).is_correct, `${oSet.join('/')} ${k} ${a}`).toBe(true);
      for (const a of [badAns, toFW(badAns)]) expect(verifyItem({ question: '', student_answer: a, correct_answer: k, is_correct: true, options: oSet }).is_correct, `${oSet.join('/')} ${k} ${a}`).toBe(false);
    }
  }
};

const checkChoiceAndPinyinWidth = () => {
  const cases: Array<[string[], string, string, string]> = [
    [['A) 7', 'B) 8'], '7', 'A)', 'B)'], [['A) 7', 'B) 8'], '7', 'A', 'B'],
    [['A) 7', 'B) 8'], '7', 'A）', 'B）'], [['A. 7', 'B. 8'], '7', 'A.', 'B.'],
    [['1) 7', '2) 8'], '7', '1)', '2)'], [['1. 7', '2. 8'], '7', '1.', '2.'],
    [['sū', 'shū'], 'shū', 'shu1', 'su1'], [['sū', 'shù'], 'shù', 'shu4', 'su1'],
  ];
  cases.forEach(assertChoiceRow);
  expect([samePinyin('shu４', 'shù'), samePinyin('ｓｈｕ４', 'shù'), samePinyin('shu２', 'shù'), samePinyin('su１', 'shù')])
    .toEqual([true, true, false, false]);
};

describe('T157 F157.4 full-width signs in cleanExpr', () => {
  it('converts full-width digits, operators, brackets, comparison signs and spaces to ASCII', { meta: { guards: ['R394.17'] } }, () => {
    const pairs: Array<[string, string]> = [
      ['０１２３４５６７８９', '0123456789'], ['３＋４', '3+4'], ['９－２', '9-2'], ['９−２', '9-2'],
      ['３＊４', '3*4'], ['３×４', '3*4'], ['８／２', '8/2'], ['８÷２', '8/2'], ['３．５', '3.5'],
      ['（３＋４）', '(3+4)'], ['３＜４', '3<4'], ['５＞４', '5>4'], ['３＋４＝７', '3+4=7'], ['３\u3000＋\u3000４', '3+4'],
    ];
    for (const [src, want] of pairs) expect(cleanExpr(src)).toBe(want);
    expect([evalExpr('３＋４'), evalExpr('７'), evalExpr('９'), evalExpr('（１２÷３）＊２'), evalExpr('３．５＋１．５'), evalExpr('８\u3000／\u3000２')])
      .toEqual([7, 7, 9, 8, 5, 4]);
  });

  it('keeps ordinary input verdicts unchanged', { meta: { guards: ['R394.18'] } }, () => {
    const cases: Array<[Partial<GradedItem>, boolean, string]> = [
      [{ student_answer: '13', check: { kind: 'arith', expr: '8+5' } }, true, '13'],
      [{ student_answer: '12', check: { kind: 'arith', expr: '8+5' } }, false, '13'],
      [{ student_answer: '<', check: { kind: 'compare', left: '9', right: '6+4' } }, true, '<'],
      [{ student_answer: '>', check: { kind: 'compare', left: '9', right: '6+4' } }, false, '<'],
      [{ student_answer: '19-7=12', is_correct: true, check: { kind: 'equation' } }, true, ''],
      [{ student_answer: '19-7=11', is_correct: true, check: { kind: 'equation' } }, false, ''],
    ];
    for (const [over, ok, ans] of cases) {
      const out = verifyItem({ n: 1, question: '', student_answer: '', correct_answer: '', is_correct: false, ...over });
      expect(out.is_correct).toBe(ok);
      if (ans) expect(out.correct_answer).toBe(ans);
    }
    expect([truthOf({ kind: 'compare', left: '３', right: '４' }), normCmp('＜')]).toEqual(['<', '<']);
  });

  it('gives the same verdict across ordinary and full-width question/answer pairs for all operators and helpers', { meta: { guards: ['R394.31'] } }, () => {
    checkArithWidth();
    checkCmpWidth();
    checkEqAndReprWidth();
    checkOtherWidthHelpers();
  });

  it('gives the same verdict for ordinary and full-width choice labels, brackets and pinyin tone digits', { meta: { guards: ['R394.38'] } }, () => {
    checkChoiceAndPinyinWidth();
  });
});
