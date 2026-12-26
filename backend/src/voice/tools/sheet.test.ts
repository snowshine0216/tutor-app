import { describe, it, expect } from 'vitest';
import type { GradedItem } from '@tutor/shared';
import { confirmReading, explainNeeds, newSheet, pendingIds, sheetAttempts, sheetForVoice, sheetOpener, sheetText, withSheetExplanations } from './sheet';

const arith = (q: string, expr: string, ans: string, conf = 0.95, extra: Partial<GradedItem> = {}): GradedItem => ({
  question: q, student_answer: ans, read_confidence: conf, correct_answer: '', is_correct: true,
  check: { kind: 'arith', expr }, skill: '20以内的进位加法', explain_zh: `讲解${q}`, hint_zh: `提示${q}`, ...extra,
});
const base = (items: GradedItem[]) => newSheet({ worksheetId: 'w1', subject: 'math', title: '口算', items, skipped: ['第9题'] });
const qVoice = (s: ReturnType<typeof newSheet>) => {
  const v = sheetForVoice(s);
  if (!('confirm_first' in v)) throw new Error('Expected a question sheet');
  return v;
};

describe('homework sheet for the voice tutor', () => {
  it('re-verifies every item with the calculator (the browser copy is not trusted)', () => {
    const s = base([arith('8+5=', '8+5', '12')]); // the model said right; the calculator says 13
    expect(s.items[0]).toMatchObject({ is_correct: false, correct_answer: '13', verified: true });
  });
  it('unsure readings come first, with no verdict, so the cat confirms them before marking', () => {
    const v = qVoice(base([arith('8+5=', '8+5', '13'), arith('15-9=', '15-9', '7', 0.4)]));
    expect(v.confirm_first).toEqual([{ id: 2, question: '15-9=', read_as: '7' }]);
    expect(v.items[1]).toEqual({ id: 2, question: '15-9=', read_as: '7', status: 'needs_confirm' });
    expect(v.items[0]).toMatchObject({ id: 1, status: 'right', her_answer: '13' });
    expect(v.items[0]).not.toHaveProperty('correct_answer');
    expect(v.skipped).toEqual(['第9题']);
    expect(v.counts).toEqual({ right: 1, wrong: 0, blank: 0, needs_confirm: 1 });
  });
  it('a wrong answer is never marked before her reading is confirmed, however sure the reading (CLAUDE.md)', () => {
    const s = base([arith('8+5=', '8+5', '12', 0.99)]);
    const v = qVoice(s);
    expect(v.items[0]).toEqual({ id: 1, question: '8+5=', read_as: '12', status: 'needs_confirm' });
    expect(v.confirm_first).toEqual([{ id: 1, question: '8+5=', read_as: '12' }]);
    expect(JSON.stringify(v)).not.toContain('"13"'); // no answer leaks before the confirmation
    expect([...pendingIds(s)]).toEqual([1]);
  });
  it('after confirmation, wrong and blank items carry the answer, explanation and hint', () => {
    const v = sheetForVoice(confirmReading(base([arith('8+5=', '8+5', '12'), arith('9+4=', '9+4', '')]), 1, '12').sheet);
    expect(v.items[0]).toMatchObject({ status: 'wrong', correct_answer: '13', explain: '讲解8+5=', hint: '提示8+5=' });
    expect(v.items[1]).toMatchObject({ status: 'blank', correct_answer: '13' });
  });
  it('a confirmed or corrected reading is re-marked by the calculator', () => {
    const s = base([arith('15-9=', '15-9', '7', 0.4)]);
    const kept = confirmReading(s, 1, '7');
    expect(kept.verdict).toMatchObject({ id: 1, right: false, correct_answer: '6', checked_by: 'calculator' });
    const fixed = confirmReading(s, 1, '6');
    expect(fixed.verdict).toMatchObject({ id: 1, right: true });
    expect(fixed.sheet.confirmed).toEqual([1]);
    expect(sheetForVoice(fixed.sheet).items[0]).toMatchObject({ status: 'right', her_answer: '6' });
    expect(s.confirmed).toEqual([]); // not mutated
  });
  it('a corrected non-math reading is compared with the answer key', () => {
    const word: GradedItem = { question: 'apple 的意思', student_answer: '香焦', read_confidence: 0.5, correct_answer: '苹果', is_correct: false, check: { kind: 'none' } };
    expect(confirmReading(base([word]), 1, ' 苹果 ').verdict).toMatchObject({ right: true, checked_by: 'answer key' });
  });
  it('B1 (R48): a corrected reading in the instruction\'s other language is right by the accepted answers', { meta: { guards: ['R48.3'] } }, () => {
    const word: GradedItem = { question: '图形是按照 ____ 分组的。', student_answer: '大', read_confidence: 0.5, correct_answer: 'size', accepted_answers: ['大小'], is_correct: false, check: { kind: 'none' } };
    expect(confirmReading(base([word]), 1, '大小').verdict).toMatchObject({ right: true, checked_by: 'answer key' });
  });
  it('B3 (R49): the voice tutor gets each question\'s options and the sheet notes, also before a reading is confirmed', { meta: { guards: ['R49.3'] } }, () => {
    const q: GradedItem = { n: 1, question: 'A: Where are you from? B: ___', options: ['I am from Canada.', 'I live in China.'], student_answer: 'I live in China.', read_confidence: 0.5, correct_answer: 'I am from Canada.', is_correct: false, check: { kind: 'none' } };
    const v = qVoice(newSheet({ worksheetId: 'w', subject: 'english', title: 'My school', items: [q], notes: ['知识点总结: Where are you from? → I am from …'] }));
    expect(v.notes).toEqual(['知识点总结: Where are you from? → I am from …']);
    expect(v.items[0]).toMatchObject({ options: ['I am from Canada.', 'I live in China.'] });
    expect(v.confirm_first[0]).toMatchObject({ options: ['I am from Canada.', 'I live in China.'] });
  });
  it('B5a (R51): every homework verdict ends by asking whether to go on', { meta: { guards: ['R51.2'] } }, () => {
    const v = confirmReading(base([arith('8+5=', '8+5', '13')]), 1, '13').verdict as { next: string };
    expect(v.next).toMatch(/要做下一题吗/);
  });
  it('B4 B5b (R50, R52): an English wrong answer: why and what to watch in English, "Do you understand?", Chinese only after no, no plain re-read', { meta: { guards: ['R50.2', 'R52.3'] } }, () => {
    const q: GradedItem = { n: 1, question: 'A: Where are you from? B: ___', options: ['I am from Canada.', 'I live in China.'], student_answer: 'I live in China.', read_confidence: 0.95, correct_answer: 'I am from Canada.', is_correct: false, check: { kind: 'none' }, hint_zh: '看问的是哪里来', hint_en: 'Is it asking where you live, or where you are from?' };
    const s = newSheet({ worksheetId: 'w', subject: 'english', title: 'My school', items: [q] });
    expect(sheetForVoice(s).next).toMatch(/English[^]*as printed[^]*not translate/i);
    const v = confirmReading(s, 1, 'I live in China.').verdict as { next: string; hint: string };
    expect(v.hint).toBe('Is it asking where you live, or where you are from?');
    expect(v.next).toMatch(/why[^]*watch/i);
    expect(v.next).toMatch(/only after she has fixed it[^]*Shall we do the next one/i); // review #4
    expect(v.next).toMatch(/Do you understand\?/);
    expect(v.next).toMatch(/Chinese only if/i);
    expect(v.next).toMatch(/do not just read the question again/i);
    expect(v.next).toMatch(/Shall we do the next one\?/);
  });
  it('an unknown id is an error result, not a crash', () => {
    expect(confirmReading(base([arith('8+5=', '8+5', '13')]), 7, '1').verdict).toEqual({ error: '没有第 7 题' });
  });
  it('saves one attempt per problem, leaving out problems whose reading was never confirmed', () => {
    const s = base([
      arith('8+5=', '8+5', '13'),
      arith('15-9=', '15-9', '7', 0.4),
      { ...arith('飞镖', '19-7', '12'), n: 3, part: '算式', check: { kind: 'arith', expr: '19-7' } },
      { ...arith('飞镖', '6', '5', 0.3), n: 3, part: '答', check: { kind: 'arith', expr: '6' } },
    ]);
    expect(sheetAttempts(s).map((a) => a.question)).toEqual(['8+5=']);
    const done = confirmReading(confirmReading(s, 4, '6').sheet, 2, '7').sheet;
    expect(sheetAttempts(done).map((a) => [a.question, a.right, a.worksheetId])).toEqual([['8+5=', true, 'w1'], ['15-9=', false, 'w1'], ['飞镖', true, 'w1']]);
  });
});

describe('explanations for the voice sheet (D28)', () => {
  const bare = (q: string, expr: string, ans: string) => arith(q, expr, ans, 0.95, { explain_zh: undefined, hint_zh: undefined });
  it('asks only for wrong and blank items, by position', () => {
    const s = base([bare('8+5=', '8+5', '12'), bare('2+2=', '2+2', '4'), bare('9+4=', '9+4', '')]);
    expect(explainNeeds(s)).toEqual([{ id: 1, input: { question: '8+5=', student: '12', correct: '13', skill: '20以内的进位加法' } }, { id: 3, input: { question: '9+4=', student: '', correct: '13', skill: '20以内的进位加法' } }]);
  });
  it('adds them to the items, so a verdict after her confirmation carries explain and hint', () => {
    const s = base([bare('8+5=', '8+5', '12')]);
    const withEx = withSheetExplanations(s, [1], [{ explain_zh: '凑十', hint_zh: '先凑十' }], ['12']);
    expect(confirmReading(withEx, 1, '12').verdict).toMatchObject({ right: false, explain: '凑十', hint: '先凑十' });
    expect(confirmReading(s, 1, '12').verdict).toMatchObject({ explain: '', hint: '' });
  });
  it('an explanation made for a reading she has since corrected is not used (review)', { meta: { guards: ['R13.1'] } }, () => {
    const s = base([bare('8+5=', '8+5', '12')]);
    const corrected = confirmReading(s, 1, '11').sheet;
    const late = withSheetExplanations(corrected, [1], [{ explain_zh: '你写的 12…' }], ['12']);
    expect(late.items[0].explain_zh).toBeUndefined();
  });
  it('correcting a reading drops the explanation of the old reading', () => {
    const s = withSheetExplanations(base([bare('8+5=', '8+5', '12')]), [1], [{ explain_zh: '你写的 12…', hint_zh: 'h' }], ['12']);
    expect(confirmReading(s, 1, '11').verdict).toMatchObject({ explain: '', hint: '' });
    expect(confirmReading(s, 1, '12').verdict).toMatchObject({ explain: '你写的 12…' });
  });
});

describe('v0.6.1 (F4, F5): knowledge boxes first, every option explained', () => {
  const notes = ['知识点总结 My school – U.S.A, U.K, China, Canada. Where are you from? → I am from + 国家', '解题方法提示 Where do you live?'];
  const opts = ['I am from Canada.', 'I live in China.', 'I am in the U.K.'];
  const mc = (ans: string, extra: Partial<GradedItem> = {}): GradedItem => ({ n: 1, question: 'A: Where are you from? B: ___', options: opts,
    student_answer: ans, read_confidence: 0.95, correct_answer: 'I am from Canada.', is_correct: ans === 'I am from Canada.', check: { kind: 'none' }, ...extra });
  const english = (items: GradedItem[], withNotes = true) =>
    newSheet({ worksheetId: 'e1', subject: 'english', title: 'My school', items, ...(withNotes ? { notes } : {}) });

  it('F4 (R60): a sheet with knowledge boxes hands them over as teach_first, and next teaches them before any question', { meta: { guards: ['R60.1'] } }, () => {
    const v = qVoice(english([mc('I live in China.')]));
    expect(v.teach_first).toEqual(notes);
    expect(v.next.indexOf('teach_first')).toBeLessThan(v.next.indexOf('confirm_first'));
    expect(v.next).toMatch(/never skip/i);
  });
  it('F4 (R60): no boxes, no teach_first and no teaching step', { meta: { guards: ['R60.2'] } }, () => {
    const v = sheetForVoice(english([mc('I am from Canada.')], false));
    expect(v).not.toHaveProperty('teach_first');
    expect(v.next).not.toContain('teach_first');
  });
  it('F4 (R60): read_sheet_text for the whole sheet teaches the boxes first; one question does not', { meta: { guards: ['R60.3'] } }, () => {
    const s = english([mc('I live in China.')]);
    expect(sheetText(s).next).toMatch(/读题之前先.*notes|notes.*读题之前先/);
    expect(sheetText(s, 1).next).not.toMatch(/notes/);
  });
  it('H1 (R69): read_sheet_text says read it as printed, no method or tips unless she asks how', { meta: { guards: ['R69.2'] } }, () => {
    const t = sheetText(english([mc('I live in China.')]), 1).next;
    expect(t).toMatch(/只读题[^]*不讲方法/);
    expect(t).toMatch(/所有选项[^]*英语[^]*不加解释/);
    expect(t).toMatch(/怎么做[^]*才[^]*提示/);
    expect(t).not.toMatch(/每次讲/);
    const math = newSheet({ worksheetId: 'm1', subject: 'math', title: 'Count', items: [mc('I live in China.', { question: 'Tom has 8 cards. How many are left?', options: [] })] });
    expect(sheetText(math, 1).next).toMatch(/英文[^]*先只用中文逐句翻译完整题意/);
  });
  it('F6 (R62): the opener of a new photo starts with the boxes when there are any, in the sheet\'s language', () => {
    expect(sheetOpener(english([mc('I live in China.')]))).toMatch(/key points/);
    expect(sheetOpener(english([mc('I live in China.')], false))).toMatch(/question 1/);
    expect(sheetOpener(base([arith('8+5=', '8+5', '13')]))).toMatch(/第一题/);
  });
  it('F5 (R59): a wrong options answer says what her option means; once she fixes it every option is gone through', { meta: { guards: ['R59.2'] } }, () => {
    const s = english([mc('I live in China.')]);
    const wrong = confirmReading(s, 1, 'I live in China.');
    expect(wrong.verdict).toMatchObject({ options: opts, next: expect.stringMatching(/option she chose means/) });
    const fixed = confirmReading(wrong.sheet, 1, 'I am from Canada.');
    expect(fixed.verdict).toMatchObject({ right: true, next: expect.stringMatching(/every option/) });
  });
  it('F5 (R59): a first-try right answer does not lecture through the options', { meta: { guards: ['R59.1'] } }, () => {
    const r = confirmReading(english([mc('I am from Canada.')]), 1, 'I am from Canada.');
    expect(r.verdict).not.toMatchObject({ next: expect.stringMatching(/every option/) });
  });
  it('F5 (R59): the background explanation gets the options', { meta: { guards: ['R59.3'] } }, () => {
    expect(explainNeeds(english([mc('I live in China.')]))[0].input).toMatchObject({ options: opts });
  });
});

it('F08: passes the graded item’s skill to the explanation, not to the voice model', () => {
  const s = newSheet({ worksheetId: 'w', subject: 'math', title: '加法', items: [
    { question: '8+5=', student_answer: '12', correct_answer: '13', is_correct: false, skill: '进位加法' } as never,
  ] });
  expect(explainNeeds(s)[0].input).toMatchObject({ skill: '进位加法' });
  expect(JSON.stringify(sheetForVoice(s))).not.toContain('进位加法');
});
