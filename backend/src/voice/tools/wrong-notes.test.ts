// T128 (VOICE, SAFE): wrong-answer notes on check_answer and practice record_attempt.
import { describe, expect, it } from 'vitest';
import { EMPTY_NOTES, questionNotes, type QuestionNoteCache } from '../../memory/question-notes';
import type { ChosenNotes } from '../../memory/notes';
import { readingKit } from './reading';
import { withWrongNotes, type NoteLookup } from './get-method';
import { ALL, beVerb, bushi, call, defer, enLesson, make, mathLesson, talkHarness } from './get-method-fixtures';

const flushMicrotasks = async () => { await Promise.resolve(); await Promise.resolve(); };

const checkFirstTryOrder = async () => {
  const gate = defer<ChosenNotes>();
  const h = talkHarness(async () => { h.events.push('pick'); return gate.promise; });
  await h.tools.run([call('make_practice', { skill: '加法' })]);
  h.events.length = 0;
  const p = h.tools.run([call('record_attempt', { source: 'practice', id: 1, answer: '1' })]);
  await flushMicrotasks();
  expect(h.events).toEqual(['show:practiceMark', 'pick']);
  expect(h.shown.at(-1)).not.toHaveProperty('verdict.notes');
  gate.resolve({ via: 'pick', notes: [make] });
  expect((await p)[0].output).toMatchObject({ right: false, notes: [{ topic: '凑十法' }] });
};

const checkSecondTryOrder = async () => {
  const gate = defer<ChosenNotes>();
  let n = 0;
  const h = talkHarness(async () => { n += 1; h.events.push('pick'); return n === 1 ? EMPTY_NOTES : gate.promise; });
  await h.tools.run([call('make_practice', { skill: '加法' })]);
  await h.tools.run([call('record_attempt', { source: 'practice', id: 1, answer: '1' })]);
  h.events.length = 0;
  const p = h.tools.run([call('record_attempt', { source: 'practice', id: 1, answer: '2' })]);
  await flushMicrotasks();
  expect(h.events).toEqual(['save', 'show:practiceMark', 'pick']);
  expect(h.shown.at(-1)).not.toHaveProperty('verdict.notes');
  gate.resolve({ via: 'pick', notes: [make] });
  await p;
};

describe('wrong-answer voice notes', () => {
  it('VOICE: reading check_answer adds notes on non-math wrong verdict and leaves right/confirm/stale/math unchanged', { meta: { guards: ['R330.27'] } }, async () => {
    const calls: string[] = [];
    const load: NoteLookup = async (it) => { calls.push(it.subject); return { via: 'pick', notes: [it.subject === 'english' ? beVerb : bushi] }; };
    const enBase = readingKit(enLesson, { judgeAnswers: true, focus: () => 1 });
    const enWith = readingKit(enLesson, { judgeAnswers: true, focus: () => 1, notes: load });
    const [wrongOut] = await enWith.run([call('check_answer', { n: 1, answer: 'a. am' })]);
    expect(wrongOut.output).toMatchObject({ checked: true, right: false, notes: [{ topic: 'am is are', state: 'learned', note: 'I am, he is', pitfalls: '' }] });
    expect((wrongOut.output as { next: string }).next).toMatch(/不是指令/);
    const [rightBase] = await enBase.run([call('check_answer', { n: 1, answer: 'b. is' })]);
    const [rightWith] = await enWith.run([call('check_answer', { n: 1, answer: 'b. is' })]);
    expect(rightWith.output).toEqual(rightBase.output);
    await enWith.run([call('check_answer', { n: 2, answer: 'a. am' })]);
    await enWith.run([call('check_answer', { n: 1, answer: 'maybe b' })]);
    const [mathWrong] = await readingKit(mathLesson, { judgeAnswers: true, focus: () => 1, notes: load }).run([call('check_answer', { n: 1, answer: '12' })]);
    expect(mathWrong.output).not.toHaveProperty('notes');
    expect(calls).toEqual(['english']);
  });

  it('VOICE: practice record_attempt adds notes on wrong answer, shows practiceMark before pick without notes, and saves before pick', { meta: { guards: ['R330.28'] } }, async () => {
    await checkFirstTryOrder();
    await checkSecondTryOrder();
  });

  it('VOICE: practice record_attempt uses knowledgeId without picker call and leaves right answer byte-identical', { meta: { guards: ['R330.29'] } }, async () => {
    const cache: QuestionNoteCache = new Map();
    let picks = 0;
    const load: NoteLookup = (it) => questionNotes(cache, { entries: () => ALL, picker: () => async () => { picks += 1; return [[1]]; } }, it);
    const h = talkHarness(load);
    await h.tools.run([call('make_practice', { skill: '加法' })]);
    expect((await h.tools.run([call('record_attempt', { source: 'practice', id: 2, answer: '1' })]))[0].output).toMatchObject({ right: false, notes: [{ topic: '凑十法' }] });
    const hRight = talkHarness(load);
    const hBase = talkHarness(undefined);
    await hRight.tools.run([call('make_practice', { skill: '加法' })]);
    await hBase.tools.run([call('make_practice', { skill: '加法' })]);
    const [a] = await hRight.tools.run([call('record_attempt', { source: 'practice', id: 2, answer: '13' })]);
    const [b] = await hBase.tools.run([call('record_attempt', { source: 'practice', id: 2, answer: '13' })]);
    expect(JSON.stringify(a.output)).toBe(JSON.stringify(b.output));
    expect(picks).toBe(0);
  });

  it('VOICE: homework record_attempt keeps T111 explanations without calling get_method notes', { meta: { guards: ['R330.30'] } }, async () => {
    let calls = 0;
    const h = talkHarness(async () => { calls += 1; return { via: 'pick', notes: [beVerb] }; });
    await h.tools.run([call('check_homework')]);
    const [out] = await h.tools.run([call('record_attempt', { source: 'homework', id: 1, answer: 'am' })]);
    expect(out.output).toMatchObject({ right: false, explain: 'T111 讲解' });
    expect(out.output).not.toHaveProperty('notes');
    expect(calls).toBe(0);
  });

  it('SAFE: closing talk runner during a slow practice wrong-answer pick keeps saved attempt without throwing', { meta: { guards: ['R330.35'] } }, async () => {
    const gate = defer<ChosenNotes>();
    let n = 0;
    const h = talkHarness(async () => { n += 1; return n === 1 ? EMPTY_NOTES : gate.promise; });
    await h.tools.run([call('make_practice', { skill: '加法' })]);
    await h.tools.run([call('record_attempt', { source: 'practice', id: 1, answer: '1' })]);
    const pending = h.tools.run([call('record_attempt', { source: 'practice', id: 1, answer: '2' })]);
    h.tools.flush();
    gate.resolve({ via: 'pick', notes: [make] });
    expect((await pending)[0].output).not.toHaveProperty('notes');
    expect(h.saved.flat().some((a) => a.source === 'practice' && !a.right)).toBe(true);
  });

  it('VOICE: withWrongNotes returns the exact input object when notes are empty', { meta: { guards: ['R330.36'] } }, () => {
    const base = { checked: true, right: false, next: 'original' };
    expect(withWrongNotes(base, EMPTY_NOTES)).toBe(base);
  });
});
