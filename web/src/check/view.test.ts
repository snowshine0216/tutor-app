import { describe, it, expect } from 'vitest';
import { verifyItem, type GradedItem } from '@tutor/shared';
import { itemClass, applyEdits, mergeRegrade, explainText, allRight, practiceSeed, practiceFromCheck, homeworkAttempts, markOf, needsHelp, questionScore, showQuestion, skippedNote, exKey, explainInput, toExplain, withExplanations } from './view';

const arith = (p: Partial<GradedItem>): GradedItem => ({
  n: 1, question: '8 + 5 =', student_answer: '12', correct_answer: '13', is_correct: false,
  check: { kind: 'arith', expr: '8+5' }, read_confidence: 0.9, ...p,
});
const word = (p: Partial<GradedItem>): GradedItem => ({
  n: 2, question: 'c_t (cat)', student_answer: 'cot', correct_answer: 'cat', is_correct: false, check: { kind: 'none' }, read_confidence: 0.6, ...p,
});

describe('itemClass', () => {
  it('before confirmation only low-confidence readings are marked (yellow)', () => {
    expect(itemClass(arith({ read_confidence: 0.5 }), false)).toBe('unsure');
    expect(itemClass(arith({}), false)).toBe('');
  });
  it('after confirmation items are ok or bad', () => {
    expect(itemClass(arith({ is_correct: true }), true)).toBe('ok');
    expect(itemClass(arith({}), true)).toBe('bad');
  });
  it('after confirmation a calculator-suspect item is unsure, not wrong', { meta: { guards: ['R4.1'] } }, () => {
    expect(itemClass(arith({ suspect: true }), true)).toBe('unsure');
  });
});

describe('applyEdits (confirm step)', () => {
  it('a 语文 reading corrected to the answer key (pinyin written another way) is right without asking the model (D31)', () => {
    const it0: GradedItem = { n: 1, question: '树 的拼音', student_answer: 'shu', correct_answer: 'shù', is_correct: false, check: { kind: 'none' } };
    const { items, redo } = applyEdits([it0], { 0: 'shu4' });
    expect(items[0]).toMatchObject({ is_correct: true, error_type: '' });
    expect(redo).toEqual([]);
  });
  it('re-verifies edited math answers with the calculator and needs no model call', () => {
    const { items, redo } = applyEdits([arith({})], { 0: '13' });
    expect(items[0]).toMatchObject({ student_answer: '13', is_correct: true, verified: true });
    expect(redo).toEqual([]);
  });
  it('edited non-math answers are sent for regrade unless they match the answer key; unedited ones are not', () => {
    const items = [arith({}), word({})];
    expect(applyEdits(items, { 1: 'cut' }).redo).toEqual([{ i: 1, n: 2, question: 'c_t (cat)', answer: 'cut', correct_answer: 'cat' }]);
    const key = applyEdits(items, { 1: 'cat' });
    expect(key.redo).toEqual([]);
    expect(key.items[1]).toMatchObject({ is_correct: true });
    expect(applyEdits(items, { 1: 'cot' }).redo).toEqual([]);
  });
  it('B1 (R48): an edit to the other-language form of the key (大小 for size) is right; another edit sends key and accepted answers to the regrade', { meta: { guards: ['R48.2'] } }, () => {
    const it0 = word({ n: 1, question: 'Fill in with shape, size or colour / 用形状、大小或颜色填空。图形是按照 ____ 分组的。', student_answer: '大', correct_answer: 'size', accepted_answers: ['大小'] });
    const ok = applyEdits([it0], { 0: '大小' });
    expect(ok.items[0]).toMatchObject({ is_correct: true, error_type: '' });
    expect(ok.redo).toEqual([]);
    expect(applyEdits([it0], { 0: '颜色' }).redo).toEqual([{ i: 0, n: 1, question: it0.question, answer: '颜色', correct_answer: 'size', accepted_answers: ['大小'] }]);
  });
  it('does not mutate the input', () => {
    const items = [arith({})];
    applyEdits(items, { 0: '13' });
    expect(items[0].student_answer).toBe('12');
  });
});

describe('mergeRegrade', () => {
  it('updates matching items by n, mapping error_type none to empty', () => {
    const out = mergeRegrade([arith({}), word({ student_answer: 'cat' })], [{ n: 2, is_correct: true, correct_answer: 'cat', error_type: '' }]);
    expect(out[1]).toMatchObject({ is_correct: true, correct_answer: 'cat', error_type: '' });
    expect(out[0]).toMatchObject({ is_correct: false });
  });
  it('G1b (R64): two corrected items of one question (same n) each get their own result, by position', { meta: { guards: ['R64.1'] } }, () => {
    const shu = word({ n: 2, part: '叔叔', question: '读生字选一选：叔叔', student_answer: 'shū', correct_answer: 'shū shu' });
    const nai = word({ n: 2, part: '奶奶', question: '读生字选一选：奶奶', student_answer: 'nǎi', correct_answer: 'nǎi nai' });
    const out = mergeRegrade([arith({}), shu, nai], [
      { i: 1, n: 2, is_correct: true, correct_answer: 'shū', error_type: '' },
      { i: 2, n: 2, is_correct: true, correct_answer: 'nǎi', error_type: '' },
    ]);
    expect(out[1]).toMatchObject({ is_correct: true, correct_answer: 'shū' });
    expect(out[2]).toMatchObject({ is_correct: true, correct_answer: 'nǎi' });
  });
  it('G1b (R64): the regrade gets each edit\'s position, part and printed options', { meta: { guards: ['R64.2'] } }, () => {
    const choice = word({ n: 2, part: '叔叔', question: '读生字选一选：叔叔', student_answer: 'sū shū', correct_answer: 'shū', options: ['sū', 'shū'] });
    expect(applyEdits([arith({}), choice], { 1: 'sū' }).redo).toEqual([
      { i: 1, n: 2, part: '叔叔', question: '读生字选一选：叔叔', answer: 'sū', correct_answer: 'shū', options: ['sū', 'shū'] },
    ]);
  });
  it('never lets the model override a calculator-verified item', () => {
    const out = mergeRegrade([arith({ n: 1, verified: true })], [{ n: 1, is_correct: true, correct_answer: '12', error_type: '' }]);
    expect(out[0]).toMatchObject({ is_correct: false, correct_answer: '13' });
  });
});

describe('explanations', () => {
  it('picks the language, falling back to the other one', () => {
    expect(explainText({ explain_zh: '中', explain_en: 'en' } as GradedItem, 'en')).toBe('en');
    expect(explainText({ explain_zh: '中' } as GradedItem, 'en')).toBe('中');
    expect(explainText({} as GradedItem, 'zh')).toBe('');
  });
  it('allRight is true only for a non-empty all-correct list', () => {
    expect(allRight([arith({ is_correct: true })])).toBe(true);
    expect(allRight([])).toBe(false);
  });
  it('practiceSeed carries the wrong item to the Practice page', () => {
    expect(practiceSeed('math', '加法', arith({ skill: '20以内的进位加法' }))).toEqual({
      subject: 'math', skill: '20以内的进位加法', question: '8 + 5 =', student: '12', correct: '13',
    });
    expect(practiceSeed('math', '加法', arith({})).skill).toBe('加法');
  });
});

describe('practiceFromCheck (Practice defaults to the latest sheet\'s mistakes)', () => {
  it('collects wrong items, skipping ones the calculator flagged as suspect', () => {
    const items = [arith({}), arith({ n: 2, is_correct: true }), arith({ n: 3, suspect: true }), word({ skill: 'Phonics' })];
    expect(practiceFromCheck({ subject: 'math', title: '加减法', items })).toEqual({
      subject: 'math', skill: '加减法',
      mistakes: [{ question: '8 + 5 =', student: '12', correct: '13' }, { question: 'c_t (cat)', student: 'cot', correct: 'cat' }],
    });
  });
  it('is null when everything is right', () => {
    expect(practiceFromCheck({ subject: 'math', title: 't', items: [arith({ is_correct: true })] })).toBeNull();
  });
  it('falls back to the first mistake skill when there is no title', () => {
    expect(practiceFromCheck({ subject: 'math', title: '', items: [arith({ skill: '进位加法' })] })?.skill).toBe('进位加法');
  });
});

describe('homeworkAttempts', () => {
  it('one attempt per confirmed item, skipping calculator-suspect items', () => {
    const items = [arith({ skill: '进位加法', error_type: 'careless' }), arith({ n: 2, is_correct: true, student_answer: '13' }), arith({ n: 3, suspect: true })];
    expect(homeworkAttempts({ worksheetId: 'w1', subject: 'math', title: '加法', items })).toEqual([
      { source: 'homework', subject: 'math', skill: '进位加法', question: '8 + 5 =', student: '12', correct: '13', right: false, err: 'careless', worksheetId: 'w1' },
      { source: 'homework', subject: 'math', skill: '加法', question: '8 + 5 =', student: '13', correct: '13', right: true, err: '', worksheetId: 'w1' },
    ]);
  });
});

describe('blank answers and multi-step questions', () => {
  const blank = arith({ student_answer: '', error_type: 'blank' });
  it('a blank answer is grey "not written yet", never a red cross', () => {
    expect(itemClass(blank, true)).toBe('blank');
    expect(markOf(blank)).toBe('○');
    expect(markOf(arith({}))).toBe('✗');
    expect(markOf(arith({ is_correct: true }))).toBe('✓');
    expect(markOf(arith({ suspect: true }))).toBe('?');
  });
  it('an unanswered question is available for practice without counting as an answer', () => {
    const r = { worksheetId: 'w', subject: 'math' as const, title: '加法', items: [arith({ is_correct: true, student_answer: '13' }), blank] };
    expect(homeworkAttempts(r)).toEqual([
      expect.objectContaining({ right: true }),
    ]);
    expect(practiceFromCheck(r)?.mistakes).toEqual([{ question: '8 + 5 =', student: '', correct: '13' }]);
  });
  it('a blank shows its solution and the explain/practice buttons, like a wrong answer', () => {
    expect(needsHelp(blank)).toBe(true);
    expect(needsHelp(arith({}))).toBe(true);
    expect(needsHelp(arith({ is_correct: true }))).toBe(false);
    expect(needsHelp(arith({ suspect: true }))).toBe(false);
  });
  it('the question text shows once for the steps of one question', () => {
    const steps = [arith({ n: 1, part: '算式' }), arith({ n: 1, part: '答' }), arith({ n: 2 })];
    expect(steps.map((_, i) => showQuestion(steps, i))).toEqual([true, false, true]);
  });
  it('skipped questions get a short note', () => {
    expect(skippedNote([], 'zh')).toBe('');
    expect(skippedNote(['第2题右边没拍全'], 'zh')).toBe('有 1 道题没拍全，没有批改：第2题右边没拍全。请重新拍一张。');
    expect(skippedNote(['q3 cut off'], 'en')).toMatch(/^1 question was cut off/);
  });
});

describe('a multi-step question is one problem', () => {
  const full = 'Benny有19支飞镖，Casey比Benny少7支飞镖。Benny给Casey多少支飞镖，才能使Benny比Casey多1支飞镖？';
  const steps = [
    arith({ n: 1, part: '算式', question: full, student_answer: '19-7=12', correct_answer: '19-7=12', is_correct: true, check: { kind: 'equation' }, skill: '移多补少' }),
    arith({ n: 1, part: '答', question: 'Benny给Casey ____ 支飞镖。', student_answer: '', correct_answer: '3', error_type: 'blank', check: { kind: 'none' }, skill: '移多补少' }),
  ];
  const sheet = { worksheetId: 'w', subject: 'math' as const, title: '移多补少', items: steps };
  it('saves one attempt with the full question and the wrong step: what she wrote and what was expected', () => {
    expect(homeworkAttempts(sheet)).toEqual([expect.objectContaining({
      question: full, right: false, err: 'blank', student: '答：空着', correct: '答：3', skill: '移多补少',
    })]);
  });
  it('a problem is right only when every step is right', () => {
    const ok = homeworkAttempts({ ...sheet, items: [steps[0], { ...steps[1], student_answer: '3', is_correct: true, error_type: '' }] });
    expect(ok).toEqual([expect.objectContaining({ right: true, err: '', student: '算式：19-7=12；答：3' })]);
  });
  it('practice gets the full question too', () => {
    expect(practiceFromCheck(sheet)?.mistakes).toEqual([{ question: full, student: '答：空着', correct: '答：3' }]);
  });
  it('items without a part are separate problems even if they share a number', () => {
    expect(homeworkAttempts({ ...sheet, items: [arith({ n: 1 }), arith({ n: 1, question: '9 + 4 =' })] })).toHaveLength(2);
  });
  it('the score counts problems, not steps', () => {
    expect(questionScore(steps)).toEqual({ right: 0, total: 1 });
    expect(questionScore([arith({ n: 1, is_correct: true }), arith({ n: 2 }), arith({ n: 3, is_correct: true })])).toEqual({ right: 2, total: 3 });
  });
});

describe('background explanations (D27)', () => {
  const wrong = { n: 1, question: '8 + 5 =', student_answer: '12', correct_answer: '13', is_correct: false, check: { kind: 'arith' as const, expr: '8+5' } };
  const right = { n: 2, question: '2 + 2 =', student_answer: '4', correct_answer: '4', is_correct: true, check: { kind: 'arith' as const, expr: '2+2' } };
  const blank = { n: 3, part: '答', question: '一共几个？', student_answer: '', correct_answer: '7', is_correct: false };

  it('explains only wrong and blank items that have no explanation yet and are not already asked for', () => {
    const items = [wrong, right, blank].map((x) => verifyItem(x));
    expect(toExplain(items, {}, []).map((x) => x.n)).toEqual([1, 3]);
    expect(toExplain(items, { [exKey(items[0])]: { explain_zh: '凑十' } }, []).map((x) => x.n)).toEqual([3]);
    expect(toExplain(items, {}, [exKey(items[2])]).map((x) => x.n)).toEqual([1]);
  });
  it('the key does not change when the confirm step fills in a missing n (review: no second paid call)', () => {
    const { n: _n, ...noN } = wrong;
    expect(exKey({ ...noN, n: 1 })).toBe(exKey(noN));
  });
  it('the key follows the reading: an edited answer needs a new explanation', () => {
    expect(exKey({ ...wrong, student_answer: '11' })).not.toBe(exKey(wrong));
  });
  it('sends what she wrote and the right answer, with the step name', () => {
    expect(explainInput(blank)).toEqual({ question: '一共几个？', student: '', correct: '7', part: '答' });
  });
  it('fills the explanations into the items by key, leaving others as they are', () => {
    const out = withExplanations([wrong, right], { [exKey(wrong)]: { explain_zh: '凑十', hint_zh: '先凑十' } });
    expect(out[0]).toMatchObject({ explain_zh: '凑十', hint_zh: '先凑十' });
    expect(out[1]).toBe(right);
  });
});

describe('exKey (R11)', () => {
  it('exKey ignores n, so the confirm step filling in n does not start a second paid explain call', { meta: { guards: ['R11.1'] } }, () => {
    expect(exKey(arith({ n: undefined }))).toBe(exKey(arith({ n: 3 })));
  });
  it('a changed reading gets a new key', () => {
    expect(exKey(arith({ student_answer: '13' }))).not.toBe(exKey(arith({})));
  });
});

describe('deterministic matching corrections', () => {
  it('rechecks a wrong endpoint without sending it back to a paid model', () => {
    const row: GradedItem = { n: 1, question: 'Match the word — blocks', student_answer: 'h', correct_answer: 'h', is_correct: true, check: { kind: 'match', expected: 'h' } };
    const out = applyEdits([row], { 0: 'a' });
    expect(out.items[0]).toMatchObject({ is_correct: false, verified: true });
    expect(out.redo).toEqual([]);
  });
});
