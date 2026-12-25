// T128 part 4 (VOICE): spokenNumbers matching, subject order, next wording and practice staleness for 说话.
import { describe, expect, it } from 'vitest';
import { EMPTY_NOTES, questionNotes, type QuestionNoteCache } from '../../memory/question-notes';
import type { ChosenNotes } from '../../memory/notes';
import type { PracticeSet } from '../../brain/practice';
import { GET_METHOD_TALK, methodResult, type NoteLookup } from './get-method';
import { ALL, beVerb, bushi, call, defer, make, talkHarness } from './get-method-fixtures';

const cardsSet: PracticeSet = {
  setId: 'cards-1', subject: 'english', skill: 'counting', tip: null, model: 'm',
  items: [{
    level: 1, q_zh: '', q_en: 'I have 8 cards. ___ are red.',
    answer: 'eight', check: { kind: 'none' }, choices: [], hint_zh: 'count',
  }],
};

const cardsSheet = {
  ok: true,
  sheet: {
    worksheetId: 'w-cards', subject: 'english', title: 'Cards', skipped: [],
    items: [{ question: 'I have 8 cards. ___ are red.', student_answer: '7', read_confidence: 1, correct_answer: '8', is_correct: false, check: { kind: 'none' }, options: ['7', '8'] }],
  },
};

const secondSet: PracticeSet = {
  setId: 'p2', subject: 'math', skill: '减法', tip: null, model: 'm',
  items: [{ level: 1, q_zh: '9 - 4 = ?', q_en: '', answer: '5', check: { kind: 'arith', expr: '9-4' }, choices: [], hint_zh: '' }],
};

const dupSet: PracticeSet = {
  setId: 'm-dup', subject: 'math', skill: 'dup', tip: null, model: 'm',
  items: [
    { level: 1, q_zh: '8 + 5 = ?', q_en: '', answer: '13', check: { kind: 'arith', expr: '8+5' }, choices: [], hint_zh: '' },
    { level: 2, q_zh: '8+5=?', q_en: '', answer: '13', check: { kind: 'arith', expr: '8+5' }, choices: [], hint_zh: '' },
  ],
};

const dupSheet = {
  ok: true,
  sheet: {
    worksheetId: 'w-dup', subject: 'math', title: 'Dup', skipped: [],
    items: [
      { question: '9-4=?', student_answer: '4', read_confidence: 1, correct_answer: '5', is_correct: false, check: { kind: 'arith', expr: '9-4' } },
      { question: '9 - 4 = ?', student_answer: '3', read_confidence: 1, correct_answer: '5', is_correct: false, check: { kind: 'arith', expr: '9-4' } },
    ],
  },
};

const dynamicRunner = (load: NoteLookup) => {
  const sets = [cardsSet, secondSet];
  let idx = 0;
  return import('./runner').then(({ makeTools }) => makeTools({
    askBrowser: async () => cardsSheet,
    practice: async () => sets[idx++] ?? secondSet,
    learner: () => ({ totalAttempts: 0, rightAttempts: 0, accuracy: 0, weakSkills: [], recentMistakes: [], dueReview: [] } as never),
    save: () => undefined,
    show: () => undefined,
    notes: load,
  }));
};

describe('talk get_method and practice notes (part 4)', () => {
  it('VOICE: talk get_method matches spokenNumbers sheet and practice items ignoring case, spaces and punctuation, sharing one pick', { meta: { guards: ['R330.65'] } }, async () => {
    const cache: QuestionNoteCache = new Map();
    const seenKeys: string[] = [];
    let picks = 0;
    const load: NoteLookup = (it) => {
      seenKeys.push(it.key);
      return questionNotes(cache, { entries: () => ALL, picker: () => async () => { picks += 1; return [[4]]; } }, it);
    };
    const hSheet = talkHarness(load, cardsSet, cardsSheet);
    await hSheet.tools.run([call('check_homework')]);
    await hSheet.tools.run([call('get_method', { question: 'i have eight cards blank are red!', subject: 'math' })]);
    const hPractice = talkHarness(load, cardsSet);
    await hPractice.tools.run([call('make_practice', { skill: 'counting', subject: 'english' })]);
    await hPractice.tools.run([call('get_method', { question: 'I have eight cards, blank are red', subject: 'math' })]);
    await hPractice.tools.run([call('record_attempt', { source: 'practice', id: 1, answer: 'wrong' })]);
    expect(seenKeys).toEqual(['sheet:w-cards:1', 'practice:cards-1:1', 'practice:cards-1:1']);
    expect(picks).toBe(2);
  });

  it('VOICE: talk get_method requires subject and follows item, arg, practice, sheet, guess order safely', { meta: { guards: ['R330.66'] } }, async () => {
    expect(GET_METHOD_TALK.parameters.required).toEqual(['question', 'subject']);
    expect((GET_METHOD_TALK.parameters.properties as { subject?: { enum?: string[] } }).subject?.enum).toEqual(['math', 'english', 'chinese']);
    const seen: string[] = [];
    const load: NoteLookup = async (it) => { seen.push(it.subject); return { via: 'pick', notes: [bushi] }; };
    const h = talkHarness(load, cardsSet, cardsSheet);
    await h.tools.run([call('get_method', { question: 'He is my brother.' })]);
    await h.tools.run([call('get_method', { question: '8 + 5 = ?', subject: 'invalid' })]);
    await h.tools.run([call('get_method', { question: 'He is my brother', subject: 'chinese' })]);
    await h.tools.run([call('check_homework')]);
    await h.tools.run([call('get_method', { question: 'I have eight cards. blank are red.', subject: 'chinese' })]);
    await h.tools.run([call('get_method', { question: 'Unmatched 8 + 5?' })]);
    await h.tools.run([call('make_practice', { skill: 'counting', subject: 'english' })]);
    await h.tools.run([call('get_method', { question: 'Unmatched question' })]);
    await h.tools.run([call('get_method', { question: 'Unmatched question', subject: 'chinese' })]);
    expect(seen).toEqual(['english', 'math', 'chinese', 'english', 'english', 'english', 'chinese']);
  });

  it('VOICE: get_method next says not to reveal the answer only if it has not been told yet', { meta: { guards: ['R330.70'] } }, () => {
    const rule = '如果这题的答案还没有告诉她，就不要说出答案';
    expect(methodResult({ via: 'pick', notes: [beVerb] }).next).toContain(rule);
    expect(methodResult(EMPTY_NOTES).next).toContain(rule);
  });

  it('VOICE: talk get_method and practice wrong-answer notes return stale when a new practice set opens during pick', { meta: { guards: ['R330.72'] } }, async () => {
    const g1 = defer<ChosenNotes>();
    const g2 = defer<ChosenNotes>();
    let count = 0;
    const made = await dynamicRunner(() => ((count += 1) === 1 ? g1.promise : g2.promise));
    await made.run([call('make_practice', { skill: 'counting', subject: 'english' })]);
    const pMethod = made.run([call('get_method', { question: 'I have eight cards. blank are red.', subject: 'english' })]);
    const pWrong = made.run([call('record_attempt', { source: 'practice', id: 1, answer: 'wrong' })]);
    await made.run([call('make_practice', { skill: '减法', subject: 'math' })]);
    g1.resolve({ via: 'pick', notes: [beVerb] });
    g2.resolve({ via: 'pick', notes: [make] });
    expect((await pMethod)[0].output).toMatchObject({ stale: true, notes: [] });
    expect((await pWrong)[0].output).not.toHaveProperty('notes');
  });

  it('VOICE: talk get_method keeps digits apart, preserves math operators and distinguishes minus from blanks', { meta: { guards: ['R330.89'] } }, async () => {
    const seen: string[] = [];
    const mathSet: PracticeSet = {
      setId: 'm-ops', subject: 'math', skill: 'ops', tip: null, model: 'm',
      items: [
        { level: 1, q_zh: '53-1=?', q_en: '', answer: '52', check: { kind: 'arith', expr: '53-1' }, choices: [], hint_zh: '' },
        { level: 1, q_zh: '8 ___ 5', q_en: '', answer: '>', check: { kind: 'none' }, choices: [], hint_zh: '' },
      ],
    };
    const h = talkHarness(async (it) => { seen.push(it.key); return { via: 'pick', notes: [make] }; }, mathSet);
    await h.tools.run([call('make_practice', { skill: 'ops', subject: 'math' })]);
    await h.tools.run([call('get_method', { question: '5-3-1=?', subject: 'math' })]);
    await h.tools.run([call('get_method', { question: '8-5', subject: 'math' })]);
    await h.tools.run([call('get_method', { question: '5 3-1=?', subject: 'math' })]);
    expect(seen.every((k) => !k.startsWith('practice:m-ops:'))).toBe(true);
  });

  it('VOICE: talk get_method treats underscore, parens, box and spoken blank as one blank mark', { meta: { guards: ['R330.90'] } }, async () => {
    const seen: string[] = [];
    const blankSet: PracticeSet = {
      setId: 'm-blank', subject: 'math', skill: 'cmp', tip: null, model: 'm',
      items: [{ level: 1, q_zh: '8 ___ 5', q_en: '', answer: '>', check: { kind: 'none' }, choices: [], hint_zh: '' }],
    };
    const h = talkHarness(async (it) => { seen.push(it.key); return { via: 'pick', notes: [make] }; }, blankSet);
    await h.tools.run([call('make_practice', { skill: 'cmp', subject: 'math' })]);
    for (const q of ['8 （ ） 5', '8 ( ) 5', '8 □ 5', '8 blank 5']) {
      await h.tools.run([call('get_method', { question: q, subject: 'math' })]);
    }
    expect(seen).toEqual(['practice:m-blank:1', 'practice:m-blank:1', 'practice:m-blank:1', 'practice:m-blank:1']);
  });

  it('VOICE: talk get_method uses no item when two items in a sheet or practice set share the same normalized text', { meta: { guards: ['R330.91'] } }, async () => {
    const seen: string[] = [];
    const h = talkHarness(async (it) => { seen.push(it.key); return { via: 'pick', notes: [make] }; }, dupSet, dupSheet);
    await h.tools.run([call('check_homework')]);
    await h.tools.run([call('get_method', { question: '9 - 4 = ?', subject: 'math' })]);
    await h.tools.run([call('make_practice', { skill: 'dup', subject: 'math' })]);
    await h.tools.run([call('get_method', { question: '8 + 5 = ?', subject: 'math' })]);
    expect(seen.every((k) => k.startsWith('talk:'))).toBe(true);
  });
});
