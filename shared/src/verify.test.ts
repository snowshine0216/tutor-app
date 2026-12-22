import { describe, it, expect } from 'vitest';
import { acceptedOf, evalExpr, toNum, normCmp, truthOf, verifyItem, rightAnswer, fixItem, needsConfirm, itemStatus, answerKeyMatch, equationTrue, norm } from './verify';
import type { GradedItem } from './types';

const item = (over: Partial<GradedItem>): GradedItem => ({
  n: 1, question: '', student_answer: '', correct_answer: '', is_correct: false, ...over,
});

describe('evalExpr', () => {
  it('adds with carrying: 8+5 = 13', () => expect(evalExpr('8+5')).toBe(13));
  it('respects precedence and brackets', () => expect(evalExpr('2+3×(4-1)')).toBe(11));
  it('accepts ÷, full-width brackets and spaces', () => expect(evalExpr('（12 ÷ 3）+ 1')).toBe(5));
  it('accepts unicode minus and full-width plus from OCR', () => expect(evalExpr('15−9＋1')).toBe(7));
  it('returns null for garbage', () => expect(evalExpr('8+')).toBeNull());
  it('returns null for empty input', () => expect(evalExpr('')).toBeNull());
  it('returns null for division by zero', () => expect(evalExpr('1/0')).toBeNull());
});

describe('toNum', () => {
  it('reads digits inside text', () => expect(toNum('13个')).toBe(13));
  it('reads 十三', () => expect(toNum('十三')).toBe(13));
  it('reads 二十', () => expect(toNum('二十')).toBe(20));
  it('reads 一百零五', () => expect(toNum('一百零五')).toBe(105));
  it('reads 两', () => expect(toNum('两')).toBe(2));
  it('returns null for blank', () => expect(toNum('')).toBeNull());
});

describe('normCmp', () => {
  it.each([['>', '>'], ['＞', '>'], ['大于', '>'], ['<', '<'], ['小于', '<'], ['＝', '='], ['等于', '=']])(
    '%s → %s', (input, out) => expect(normCmp(input)).toBe(out),
  );
  it('returns null for anything else', () => expect(normCmp('?')).toBeNull());
});

describe('truthOf', () => {
  it('arith: 8+□=13 is checked as 13-8', () => expect(truthOf({ kind: 'arith', expr: '13-8' })).toBe(5));
  it('compare: 9 ○ 6+4 is <', () => expect(truthOf({ kind: 'compare', left: '9', right: '6+4' })).toBe('<'));
  it('compare: equal sides give =', () => expect(truthOf({ kind: 'compare', left: '5+5', right: '10' })).toBe('=')); 
  it('none: no truth', () => expect(truthOf({ kind: 'none' })).toBeNull());
  it('missing check: no truth', () => expect(truthOf(undefined)).toBeNull());
});

describe('verifyItem', () => {
  it('marks 8+5=12 wrong, sets correct answer 13, careless by default', () => {
    const out = verifyItem(item({ student_answer: '12', is_correct: false, check: { kind: 'arith', expr: '8+5' } }));
    expect(out).toMatchObject({ is_correct: false, correct_answer: '13', verified: true, error_type: 'careless' });
  });
  it('overrides an AI verdict that disagrees with the calculator', () => {
    const out = verifyItem(item({ student_answer: '12', is_correct: true, check: { kind: 'arith', expr: '8+5' } }));
    expect(out).toMatchObject({ is_correct: false, calcFixed: true });
  });
  it('accepts Chinese numerals: 十三 for 8+5', () => {
    const out = verifyItem(item({ student_answer: '十三', check: { kind: 'arith', expr: '8+5' } }));
    expect(out.is_correct).toBe(true);
  });
  it('blank: 15-□=9 left empty is wrong with error_type blank', () => {
    const out = verifyItem(item({ student_answer: '', check: { kind: 'arith', expr: '15-9' } }));
    expect(out).toMatchObject({ is_correct: false, correct_answer: '6', error_type: 'blank' });
  });
  it('blank filled correctly: 15-□=9 answered 6', () => {
    expect(verifyItem(item({ student_answer: '6', check: { kind: 'arith', expr: '15-9' } })).is_correct).toBe(true);
  });
  it('compare: 9 ○ 6+4 answered > is wrong, keeps the AI error type', () => {
    const out = verifyItem(item({ student_answer: '>', is_correct: false, error_type: 'concept', check: { kind: 'compare', left: '9', right: '6+4' } }));
    expect(out).toMatchObject({ is_correct: false, correct_answer: '<', error_type: 'concept' });
  });
  it('clears error_type when correct', () => {
    const out = verifyItem(item({ student_answer: '13', error_type: 'careless', check: { kind: 'arith', expr: '9+4' } }));
    expect(out).toMatchObject({ is_correct: true, error_type: '' });
  });
  it('leaves non-math items to the AI verdict', () => {
    const it0 = item({ student_answer: 'cat', is_correct: true, correct_answer: 'cat', check: { kind: 'none' } });
    expect(verifyItem(it0)).toEqual({ ...it0, error_type: undefined });
  });
  it('normalizes error_type "none" to empty', () => {
    expect(verifyItem(item({ student_answer: 'cat', error_type: 'none', check: { kind: 'none' } })).error_type).toBe('');
  });
  it('does not mutate its argument', () => {
    const input = item({ student_answer: '12', is_correct: true, check: { kind: 'arith', expr: '8+5' } });
    const copy = JSON.parse(JSON.stringify(input));
    verifyItem(input);
    expect(input).toEqual(copy);
  });
});

describe('rightAnswer (practice)', () => {
  it('arith accepts digits or Chinese numerals', () => {
    const p = { answer: '11', check: { kind: 'arith' as const, expr: '9+2' } };
    expect([rightAnswer(p, '11'), rightAnswer(p, '十一'), rightAnswer(p, '12')]).toEqual([true, true, false]);
  });
  it('arith rejects empty', () => expect(rightAnswer({ answer: '0', check: { kind: 'arith', expr: '1-1' } }, '')).toBe(false));
  it('compare accepts symbols and words', () => {
    const p = { answer: '<', check: { kind: 'compare' as const, left: '9', right: '10' } };
    expect([rightAnswer(p, '小于'), rightAnswer(p, '<'), rightAnswer(p, '>')]).toEqual([true, true, false]);
  });
  it('text ignores case, spaces and punctuation', () => {
    expect(rightAnswer({ answer: 'Red', check: { kind: 'none' } }, ' red. ')).toBe(true);
  });
});

describe('fixItem (practice)', () => {
  it('the answer key comes from the calculator (normalized), and a disagreeing AI answer drops the question', () => {
    expect(fixItem({ level: 1, q_zh: '9 + 2 = ?', answer: '十一', check: { kind: 'arith', expr: '9+2' } })?.answer).toBe('11');
    expect(fixItem({ level: 1, q_zh: '9 + 2 = ?', answer: '12', check: { kind: 'arith', expr: '9+2' } })).toBeNull();
  });
  it('adds the answer to choices when missing', () => {
    const out = fixItem({ level: 1, q_en: 'Which is red?', answer: 'apple', choices: ['banana', 'grape'] });
    expect(out?.choices).toEqual(['banana', 'grape', 'apple']);
  });
  it('defaults choices to an empty list', () => {
    expect(fixItem({ level: 2, q_zh: 'x', answer: '1' })?.choices).toEqual([]);
  });
  it('drops items with no question text', () => expect(fixItem({ level: 1, answer: '1' })).toBeNull());
  it('T53c: a hint that gives the answer is removed, so she never sees the answer after a wrong try', { meta: { guards: ['R30.1'] } }, () => {
    const out = fixItem({ level: 1, q_zh: '8 和 4，给几个一样多？', answer: '2', check: { kind: 'arith', expr: '(8-4)÷2' }, hint_zh: '8-4=4，4 分成 2 和 2，给 2 个。', hint_en: 'How many more does 8 have?' });
    expect(out).not.toHaveProperty('hint_zh');
    expect(out?.hint_en).toBe('How many more does 8 have?');
    expect(fixItem({ level: 1, q_zh: '9 + 4 = ?', answer: '13', check: { kind: 'arith', expr: '9+4' }, hint_zh: '先凑十：9 + 1 = 10。' })?.hint_zh).toBe('先凑十：9 + 1 = 10。');
  });
});

describe('prototype sample data', () => {
  const SAMPLE = [
    { expr: '9+4', ans: '13', ok: true }, { expr: '8+5', ans: '12', ok: false },
    { expr: '7+6', ans: '13', ok: true }, { expr: '6+5', ans: '11', ok: true },
  ];
  it.each(SAMPLE)('$expr answered $ans → $ok', ({ expr, ans, ok }) => {
    expect(verifyItem(item({ student_answer: ans, check: { kind: 'arith', expr } })).is_correct).toBe(ok);
  });
  it('sample practice set answers all match the calculator', () => {
    const exprs = ['9+2', '8+3', '7+5', '6+8', '15-9', '8+6'];
    expect(exprs.map((e) => evalExpr(e))).toEqual([11, 11, 12, 14, 6, 14]);
  });
});

describe('needsConfirm (SPEC §4.1: confirm readings below 0.75)', () => {
  it.each([[0.74, true], [0.75, false], [0.9, false], [undefined, true]])('confidence %s → %s', (c, want) =>
    expect(needsConfirm({ read_confidence: c })).toBe(want));
});

describe('Grade 1 plausibility guard (wrong formula from the model)', () => {
  const darts: GradedItem = {
    n: 1, question: 'Benny 给 Casey 多少支飞镖…', student_answer: '19-7=12', correct_answer: '3', is_correct: false,
    check: { kind: 'arith', expr: '(19-7-1)÷2' },
  };
  it('a non-whole or negative result means the formula is wrong: flag the item, never show 5.5', () => {
    const v = verifyItem(darts);
    expect(v).toMatchObject({ suspect: true, correct_answer: '3' });
    expect(v.verified).toBeUndefined();
    expect(verifyItem({ ...darts, check: { kind: 'arith', expr: '3-5' } }).suspect).toBe(true);
  });
  it('a whole result is verified as before', () => {
    expect(verifyItem({ ...darts, check: { kind: 'arith', expr: '(19-(19-7)-1)÷2' } })).toMatchObject({ verified: true, correct_answer: '3' });
  });
  it('practice questions with an impossible formula are dropped', () => {
    expect(fixItem({ level: 1, q_zh: 'x', answer: '5.5', check: { kind: 'arith', expr: '11/2' } })).toBeNull();
  });
});

describe('fixItem drops questions whose answer key disagrees with the calculator', () => {
  const base = { level: 5, q_zh: '小白兔有 18 根，小猴子有 11 根…' };
  it('model answer 3 but formula gives 4 → dropped (question or formula is broken)', () => {
    expect(fixItem({ ...base, answer: '3', check: { kind: 'arith', expr: '(18-11+1)/2' } })).toBeNull();
  });
  it('agreeing answers are kept, including 十三 vs 13 and "13个"', () => {
    expect(fixItem({ ...base, answer: '十三', check: { kind: 'arith', expr: '8+5' } })?.answer).toBe('13');
    expect(fixItem({ ...base, answer: '13个', check: { kind: 'arith', expr: '8+5' } })?.answer).toBe('13');
  });
  it('compare items must agree too; a missing model answer falls back to the calculator', () => {
    expect(fixItem({ ...base, answer: '>', check: { kind: 'compare', left: '9', right: '6+4' } })).toBeNull();
    expect(fixItem({ ...base, check: { kind: 'compare', left: '9', right: '6+4' } })?.answer).toBe('<');
  });
});

describe('an arithmetic check the calculator cannot evaluate never keeps the model verdict', () => {
  it('unparseable formula → suspect ("?" for a grown-up), not the model\'s ✓', () => {
    ['15-□', '13-8=5', '十三-8'].forEach((expr) =>
      expect(verifyItem(item({ question: '8+5=', student_answer: '12', is_correct: true, check: { kind: 'arith', expr } }))).toMatchObject({ suspect: true }));
    expect(verifyItem(item({ student_answer: '>', is_correct: true, check: { kind: 'compare', left: '9', right: '六+4' } }))).toMatchObject({ suspect: true });
  });
  it('items with no calculator check (English, words) keep the model verdict', () => {
    expect(verifyItem(item({ student_answer: 'cat', is_correct: true, check: { kind: 'none' } }))).not.toHaveProperty('suspect');
  });
});

describe('multi-step word problems (2026-12-10 darts report)', () => {
  const formula = (student: string, model_ok = true): GradedItem => ({
    n: 1, part: '算式', question: 'Benny 有 19 支…（列式）', student_answer: student, correct_answer: '19-7=12', is_correct: model_ok,
    check: { kind: 'equation' },
  });
  it('equation: the child\'s own formula is checked by the calculator (19-7=12 is true → keep the model verdict)', () => {
    expect(verifyItem(formula('19-7=12'))).toMatchObject({ is_correct: true, verified: true });
    expect(verifyItem(formula('19 － 7 ＝ 12'))).toMatchObject({ is_correct: true, verified: true });
  });
  it('equation: a false formula is always wrong, whatever the model said', () => {
    expect(verifyItem(formula('19-7=11'))).toMatchObject({ is_correct: false, verified: true, calcFixed: true, error_type: 'careless' });
  });
  it('equation: a true formula the model judged irrelevant stays wrong (relevance is the model\'s call)', () => {
    expect(verifyItem(formula('19+7=26', false))).toMatchObject({ is_correct: false, verified: true });
  });
  it('blank answers are "not written yet", never verified as wrong', () => {
    const blank: GradedItem = { n: 1, part: '答', question: 'Benny 给 Casey ___ 支', student_answer: ' ', correct_answer: '3', is_correct: false, check: { kind: 'arith', expr: '(7-1)÷2' } };
    expect(itemStatus(verifyItem(blank))).toBe('blank');
    expect(itemStatus(verifyItem(formula('19-7=12')))).toBe('right');
    expect(itemStatus(verifyItem(formula('19-7=11')))).toBe('wrong');
  });
  it('equation: a step the calculator had marked wrong becomes right again once the reading is corrected', () => {
    const misread = verifyItem(formula('19-7=11')); // the model read 11; the calculator flipped it to wrong
    expect(verifyItem({ ...misread, student_answer: '19-7=12' })).toMatchObject({ is_correct: true, verified: true, error_type: '' });
  });
  it('equation: correcting the reading does not turn a step the model itself judged wrong into right', () => {
    const irrelevant = verifyItem(formula('19+7=26', false));
    expect(verifyItem({ ...irrelevant, student_answer: '19+7=26' })).toMatchObject({ is_correct: false });
  });
  it('a blank step whose formula gives no whole number is suspect, never answered with "5.5"', () => {
    const blank: GradedItem = { n: 1, part: '答', question: '移多补少', student_answer: '', correct_answer: '5.5', is_correct: false, check: { kind: 'arith', expr: '(19-7-1)/2' } };
    expect(verifyItem(blank)).toMatchObject({ suspect: true });
  });
  it('a decimal correct answer with no formula is suspect too ("2.5→…")', () => {
    const it2: GradedItem = { n: 2, question: 'q', student_answer: '', correct_answer: '2.5→题目数据应为奇数差', is_correct: false, check: { kind: 'none' } };
    expect(itemStatus(verifyItem(it2))).toBe('suspect');
  });
});

describe('answerKeyMatch (non-maths answers, D31)', () => {
  it('pinyin written with tone numbers or v matches the key', () => {
    expect(answerKeyMatch('shu4', 'shù')).toBe(true);
    expect(answerKeyMatch('lv4', 'lǜ')).toBe(true);
  });
  it('a missing tone is still wrong; words and characters compare as before', () => {
    expect(answerKeyMatch('shu', 'shù')).toBe(false);
    expect(answerKeyMatch('Cat', 'cat')).toBe(true);
    expect(answerKeyMatch('树', '树')).toBe(true);
    expect(answerKeyMatch('木', '树')).toBe(false);
    expect(answerKeyMatch('', '')).toBe(false);
  });
  it('B1 (R48): an answer in the instruction\'s other language is accepted (大小 for size), another choice is not', () => {
    expect(answerKeyMatch('大小', 'size', ['大小'])).toBe(true);
    expect(answerKeyMatch('颜色', 'size', ['大小'])).toBe(false);
    expect(answerKeyMatch('大小', 'size')).toBe(false);
  });
  it('B1 (R48): verifyItem keeps an accepted equivalent right even when the model said wrong', { meta: { guards: ['R48.1'] } }, () => {
    const it0: GradedItem = { n: 1, question: '图形是按照 ____ 分组的。', student_answer: '大小', correct_answer: 'size', accepted_answers: ['大小'], is_correct: false, error_type: 'concept', check: { kind: 'none' } };
    expect(verifyItem(it0)).toMatchObject({ is_correct: true, error_type: '' });
    expect(verifyItem({ ...it0, student_answer: '颜色' }).is_correct).toBe(false);
  });
  it('review #2: the model\'s accepted list cannot turn a wrong answer right', { meta: { guards: ['R56.1'] } }, () => {
    const base: GradedItem = { n: 1, question: 'big / small → ( )', student_answer: 'colour', correct_answer: 'size', accepted_answers: ['大小', 'colour'],
      options: ['shape', 'size', 'colour'], is_correct: false, error_type: 'concept', check: { kind: 'none' } };
    expect(verifyItem(base).is_correct).toBe(false); // another printed choice is never an equivalent
    expect(verifyItem({ ...base, student_answer: '大小' }).is_correct).toBe(true);
    // Only an accepted form flips the model's verdict, not the key itself: a case-only difference stays the model's call.
    expect(verifyItem({ ...base, options: undefined, student_answer: 'Size', accepted_answers: ['大小'] }).is_correct).toBe(false);
    // A toneless form of a pinyin key is not an equivalent: a missing tone mark stays wrong.
    const pinyin: GradedItem = { ...base, options: undefined, question: '书 ( )', student_answer: 'shu', correct_answer: 'shū', accepted_answers: ['shu'] };
    expect(verifyItem(pinyin).is_correct).toBe(false);
    expect(acceptedOf(pinyin)).toEqual([]);
    expect(acceptedOf(base)).toEqual(['大小']);
  });
  it('rightAnswer uses it for choice / free-text practice answers', () => {
    expect(rightAnswer({ answer: 'shù', check: { kind: 'none' } }, 'shu4')).toBe(true);
  });
});

// T55: cases the mutation run (Stryker) showed no test pinned down. Each names what a wrong calculator would do.
describe('T55 mutation gaps: the calculator', () => {
  it('reads decimals with more than one digit after the point', () => {
    expect(evalExpr('1.25 + 1.5')).toBe(2.75);
    expect(toNum('1.25')).toBe(1.25);
  });
  it('reads a leading and an inner unary minus', () => {
    expect(evalExpr('-3+5')).toBe(2);
    expect(evalExpr('2×-3')).toBe(-6);
    expect(evalExpr('-(2+1)')).toBe(-3);
  });
  it('reads hundreds with a digit before 百, and 百 alone', () => {
    expect(toNum('二百')).toBe(200);
    expect(toNum('三百二十')).toBe(320);
    expect(toNum('百')).toBe(100);
  });
  it('compare: a bigger left side is >, and an unreadable side gives no truth', () => {
    expect(truthOf({ kind: 'compare', left: '10', right: '9' })).toBe('>');
    expect(truthOf({ kind: 'compare', left: '?', right: '5' })).toBeNull();
    expect(truthOf({ kind: 'compare', left: '5', right: '?' })).toBeNull();
  });
  it('equationTrue: true, false, and null for no equation, two = or an unreadable side', () => {
    expect([equationTrue('19-7=12'), equationTrue('19-7=11')]).toEqual([true, false]);
    expect(equationTrue('12')).toBeNull();
    expect(equationTrue('1+1=2=2')).toBeNull();
    expect(equationTrue('abc=2')).toBeNull();
    expect(equationTrue('2=abc')).toBeNull();
  });
  it('norm lowercases, drops punctuation, keeps one space between words, and reads a missing value as empty', () => {
    expect(norm(' Red  Apple. ')).toBe('red apple');
    expect(norm(undefined)).toBe('');
  });
});

describe('T55 mutation gaps: marking', () => {
  it('compare answered right is right (the compare branch is not the arithmetic one)', () => {
    const out = verifyItem(item({ student_answer: '<', is_correct: true, check: { kind: 'compare', left: '9', right: '6+4' } }));
    expect(out).toMatchObject({ is_correct: true, verified: true, error_type: '' });
  });
  it('0 is a Grade 1 answer: 5-5 answered 0 is right, not suspect', () => {
    const out = verifyItem(item({ student_answer: '0', check: { kind: 'arith', expr: '5-5' } }));
    expect(out).toMatchObject({ is_correct: true });
    expect(out.suspect).toBeUndefined();
  });
  it('an item with no check at all keeps the model verdict (and does not crash)', () => {
    const it0 = item({ student_answer: 'cat', is_correct: true, correct_answer: 'cat' });
    expect(verifyItem(it0)).toEqual({ ...it0, error_type: undefined });
  });
  it('a model correct_answer with a decimal does not make a computable item suspect', () => {
    const out = verifyItem(item({ student_answer: '13', correct_answer: '13.0', check: { kind: 'arith', expr: '8+5' } }));
    expect(out).toMatchObject({ is_correct: true, correct_answer: '13' });
    expect(out.suspect).toBeUndefined();
  });
  it('a blank non-maths answer is "not written yet", whatever the model said, and keeps its key', () => {
    const out = verifyItem(item({ student_answer: '', is_correct: true, correct_answer: 'cat', check: { kind: 'none' } }));
    expect(out).toMatchObject({ is_correct: false, error_type: 'blank', correct_answer: 'cat' });
  });
  it('a blank answer is not verified as wrong: no verified flag, error type blank', () => {
    const out = verifyItem(item({ student_answer: '', check: { kind: 'arith', expr: '15-9' } }));
    expect(out.verified).toBeUndefined();
    expect(out.error_type).toBe('blank');
  });
  it('a missing student answer counts as blank', () => {
    const out = verifyItem(item({ student_answer: undefined as unknown as string, check: { kind: 'arith', expr: '8+5' } }));
    expect(out).toMatchObject({ is_correct: false, error_type: 'blank', correct_answer: '13' });
  });
  it('when the calculator agrees with the model, calcFixed is not set', () => {
    expect(verifyItem(item({ student_answer: '13', is_correct: true, check: { kind: 'arith', expr: '8+5' } })).calcFixed).toBeUndefined();
  });
  it('equation: an answer that is not an equation is left to the model', () => {
    const it0 = item({ student_answer: '12', is_correct: true, part: '算式', check: { kind: 'equation' } });
    expect(verifyItem(it0)).toEqual({ ...it0, error_type: undefined });
  });
  it('equation: a restored step clears calcFixed', () => {
    const misread = verifyItem(item({ student_answer: '19-7=11', is_correct: true, check: { kind: 'equation' } }));
    expect(verifyItem({ ...misread, student_answer: '19-7=12' })).toMatchObject({ is_correct: true, calcFixed: false });
  });
});

describe('T55 mutation gaps: practice', () => {
  it('rightAnswer with no check compares text, and an arithmetic key that is not a number accepts nothing', () => {
    expect(rightAnswer({ answer: 'cat' } as never, 'Cat')).toBe(true);
    expect(rightAnswer({ answer: '?', check: { kind: 'arith', expr: '1+1' } }, 'x')).toBe(false);
  });
  it('a null, empty or blank model answer defers to the calculator', () => {
    for (const answer of [null, '', '  ']) {
      expect(fixItem({ level: 1, q_zh: '9 + 2 = ?', answer: answer as never, check: { kind: 'arith', expr: '9+2' } })?.answer).toBe('11');
    }
  });
  it('a compare question whose model answer agrees is kept', () => {
    expect(fixItem({ level: 1, q_zh: '9 ○ 10', answer: '<', check: { kind: 'compare', left: '9', right: '10' } })?.answer).toBe('<');
  });
  it('a question with no check keeps its answer, whatever it says', () => {
    expect(fixItem({ level: 1, q_en: 'Which sign means less?', answer: '<' })?.answer).toBe('<');
  });
  it('keeps the question text, and fills the other language and a missing answer with empty strings', () => {
    const out = fixItem({ level: 1, q_zh: '小猫有几只？' });
    expect(out).toMatchObject({ q_zh: '小猫有几只？', q_en: '', answer: '' });
    expect(fixItem({ level: 1, q_en: 'How many cats?', answer: '2' })?.q_zh).toBe('');
  });
});


describe('T57 X3-9: the practice answer also solves the exercise she sees', () => {
  it.each([
    ['9 + 9 = ___', { kind: 'arith', expr: '9+8' }, '17'],
    ['9 ○ 6 + 4', { kind: 'compare', left: '9', right: '6+3' }, '='],
    ['8 - □ = 4', { kind: 'arith', expr: '8-3' }, '5'],
    ['□ + 2 = 4', { kind: 'arith', expr: '4-1' }, '3'],
  ])('drops %s when the model check describes another exercise', (q_zh, check, answer) => {
    expect(fixItem({ level: 1, q_zh, check, answer } as Parameters<typeof fixItem>[0])).toBeNull();
  });
  it.each([
    ['9 + 9 = ___', { kind: 'arith', expr: '9+9' }, '18'],
    ['8 - □ = 4', { kind: 'arith', expr: '8-4' }, '4'],
    ['□ + 2 = 4', { kind: 'arith', expr: '4-2' }, '2'],
    ['What number goes in the box? □ + 8 = 13', { kind: 'arith', expr: '13-8' }, '5'],
    ['Question 1 9 + 9 = ?', { kind: 'arith', expr: '9+9' }, '18'],
    ['（ ）＋２＝４', { kind: 'arith', expr: '4-2' }, '2'],
    ['9 ○ 6 + 4', { kind: 'compare', left: '9', right: '6+4' }, '<'],
  ])('keeps %s when the answer solves the shown exercise', (q_zh, check, answer) => {
    expect(fixItem({ level: 1, q_zh, check, answer } as Parameters<typeof fixItem>[0])?.answer).toBe(answer);
  });
  it('checks both languages when both display an exercise', () => {
    expect(fixItem({ level: 1, q_zh: '9 + 9 = ___', q_en: '9 + 8 = ___', check: { kind: 'arith', expr: '9+9' }, answer: '18' })).toBeNull();
  });
});
