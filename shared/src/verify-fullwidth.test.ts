import { describe, expect, it } from 'vitest';
import { cleanExpr, evalExpr, normCmp, truthOf, verifyItem } from './verify';
import type { GradedItem } from './types';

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
});
