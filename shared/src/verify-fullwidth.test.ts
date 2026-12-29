import { describe, expect, it } from 'vitest';
import { cleanExpr, evalExpr, normCmp, truthOf, verifyItem } from './verify';
import type { GradedItem } from './types';

describe('T157 F157.4 full-width signs in cleanExpr', () => {
  it('converts full-width digits, operators, brackets, comparison signs and spaces to ASCII', { meta: { guards: ['R394.17'] } }, () => {
    expect(cleanExpr('０１２３４５６７８９')).toBe('0123456789');
    expect(cleanExpr('３＋４')).toBe('3+4');
    expect(cleanExpr('９－２')).toBe('9-2');
    expect(cleanExpr('９−２')).toBe('9-2');
    expect(cleanExpr('３＊４')).toBe('3*4');
    expect(cleanExpr('３×４')).toBe('3*4');
    expect(cleanExpr('８／２')).toBe('8/2');
    expect(cleanExpr('８÷２')).toBe('8/2');
    expect(cleanExpr('３．５')).toBe('3.5');
    expect(cleanExpr('（３＋４）')).toBe('(3+4)');
    expect(cleanExpr('３＜４')).toBe('3<4');
    expect(cleanExpr('５＞４')).toBe('5>4');
    expect(cleanExpr('３＋４＝７')).toBe('3+4=7');
    expect(cleanExpr('３\u3000＋\u3000４')).toBe('3+4');
    expect(evalExpr('３＋４')).toBe(7);
    expect(evalExpr('７')).toBe(7);
    expect(evalExpr('９')).toBe(9);
    expect(evalExpr('（１２÷３）＊２')).toBe(8);
    expect(evalExpr('３．５＋１．５')).toBe(5);
    expect(evalExpr('８\u3000／\u3000２')).toBe(4);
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
