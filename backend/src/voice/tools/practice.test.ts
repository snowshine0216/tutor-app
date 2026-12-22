import { describe, it, expect } from 'vitest';
import type { PracticeItem } from '@tutor/shared';
import { answerPractice, practiceForVoice, startPractice } from './practice';

const item = (level: number, q: string, expr: string, answer: string): PracticeItem =>
  ({ level, q_zh: q, q_en: '', answer, check: { kind: 'arith', expr }, choices: [], hint_zh: `想一想${q}` });
const set = { setId: 's1', subject: 'math' as const, skill: '20以内的退位减法', items: [item(1, '12-3=', '12-3', '9'), item(2, '15-7=', '15-7', '8')], tip: null, model: 'm' };

describe('practice inside a voice session', () => {
  it('gives the voice model the questions and hints but never the answers', () => {
    const v = practiceForVoice(set);
    expect(v.items).toEqual([{ id: 1, level: 1, question: '12-3=', hint: '想一想12-3=' }, { id: 2, level: 2, question: '15-7=', hint: '想一想15-7=' }]);
    expect(JSON.stringify(v)).not.toMatch(/"answer"|"9"/);
  });
  it('right on the first try is saved as right', () => {
    const r = answerPractice(startPractice(set), 1, '九');
    expect(r.verdict).toMatchObject({ id: 1, right: true });
    expect(r.attempt).toMatchObject({ source: 'practice', question: '12-3=', student: '九', correct: '9', right: true, err: '', level: 1, skill: '20以内的退位减法' });
  });
  it('first miss gives a hint (no answer, nothing saved); second miss reveals the answer and saves a wrong attempt', () => {
    const one = answerPractice(startPractice(set), 2, '9');
    expect(one.verdict).toEqual({ id: 2, right: false, tries: 1, hint: '想一想15-7=', next: expect.any(String) });
    expect(one.attempt).toBeUndefined();
    const two = answerPractice(one.state, 2, '7');
    expect(two.verdict).toMatchObject({ right: false, tries: 2, correct_answer: '8' });
    expect(two.attempt).toMatchObject({ right: false, err: 'careless', student: '7' });
    const late = answerPractice(answerPractice(one.state, 2, '8').state, 2, '8');
    expect(late.verdict).toMatchObject({ done: true });
    expect(late.attempt).toBeUndefined();
  });
  it('B5a (R51): after a question is finished the tutor asks whether to go on instead of stopping', { meta: { guards: ['R51.3'] } }, () => {
    expect((answerPractice(startPractice(set), 1, '9').verdict as { next: string }).next).toMatch(/要做下一题吗/);
    const s1 = answerPractice(startPractice(set), 1, '7').state;
    expect((answerPractice(s1, 1, '6').verdict as { next: string }).next).toMatch(/要做下一题吗/);
    expect(practiceForVoice(set).next).toMatch(/不要默默停下/);
  });
  it('B5b (R52): a first English miss explains why and what to watch, asks "Do you understand?", and does not just re-read', { meta: { guards: ['R52.2'] } }, () => {
    const en = { ...set, subject: 'english' as const, items: [{ level: 1, q_zh: '这些是什么？', q_en: 'What are these? ___ are shelves.', answer: 'These', check: { kind: 'none' } as const, choices: ['These', 'This', 'It'], hint_en: 'Look at "are": one thing or many?' }] };
    const v = answerPractice(startPractice(en), 1, 'This').verdict as { next: string; hint: string };
    expect(v.hint).toBe('Look at "are": one thing or many?');
    expect(v.next).toMatch(/why[^]*watch/i);
    expect(v.next).toMatch(/Do you understand\?/);
    expect(v.next).toMatch(/do not just read the question again/i);
    expect(v.next).not.toMatch(/next one|下一题/); // review #4: one step, then one question: her second try comes first
    expect(practiceForVoice(en).next).toMatch(/as printed[^]*not translate/i);
  });
  it('right after a hint counts as not first-try right', () => {
    const r = answerPractice(answerPractice(startPractice(set), 2, '9').state, 2, '8');
    expect(r.verdict).toMatchObject({ right: true });
    expect(r.attempt).toMatchObject({ right: false, err: 'careless', student: '8' });
  });
  it('unknown question id or no practice set is an error result', () => {
    expect(answerPractice(startPractice(set), 9, '1').verdict).toEqual({ error: '没有第 9 题' });
    expect(answerPractice(undefined, 1, '1').verdict).toEqual({ error: '还没有出练习题，先调用 make_practice' });
  });
  it('choice questions: the voice model gets the choices and "第二个" picks the second one (review: 语文 homophones)', () => {
    const set = { setId: 's', subject: 'chinese' as const, skill: '识字', tip: null, model: 'm',
      items: [{ level: 1, q_zh: '“大树”的“树”是哪个？', q_en: '', answer: '树', check: { kind: 'none' as const }, choices: ['数', '树', '书'] }] };
    expect(practiceForVoice(set).items[0]).toMatchObject({ choices: ['数', '树', '书'] });
    expect(answerPractice(startPractice(set), 1, '第二个').verdict).toMatchObject({ right: true });
    expect(answerPractice(startPractice(set), 1, 'B').verdict).toMatchObject({ right: true });
    expect(answerPractice(startPractice(set), 1, '第一个').verdict).toMatchObject({ right: false });
  });
  it('a number that is itself a choice is taken literally', () => {
    const set = { setId: 's', subject: 'english' as const, skill: 'Numbers', tip: null, model: 'm',
      items: [{ level: 1, q_zh: '', q_en: 'How many?', answer: '3', check: { kind: 'none' as const }, choices: ['2', '3', '4'] }] };
    expect(answerPractice(startPractice(set), 1, '2').verdict).toMatchObject({ right: false });
  });
  it('F5 (R59): an options question: first miss says what her choice means; the reveal goes through every choice', { meta: { guards: ['R59.5'] } }, () => {
    const choices = ['Click the mouse.', 'Put on the headphones.', 'Take a photo.'];
    const mc: PracticeItem = { level: 1, q_zh: '', q_en: 'Amy wants to see the next picture. What does she do?', answer: 'Click the mouse.', check: { kind: 'none' }, choices };
    const en = { ...set, subject: 'english' as const, items: [mc] };
    const one = answerPractice(startPractice(en), 1, 'Take a photo.');
    expect(one.verdict.next).toMatch(/option she chose means/);
    const two = answerPractice(one.state, 1, 'Put on the headphones.');
    expect(two.verdict).toMatchObject({ correct_answer: 'Click the mouse.', choices, next: expect.stringMatching(/every option/) });
    const late = answerPractice(answerPractice(startPractice(en), 1, 'Take a photo.').state, 1, 'Click the mouse.');
    expect(late.verdict.next).toMatch(/every option/);
  });
  it('F5 (R59): a question without choices keeps the old texts', { meta: { guards: ['R59.4'] } }, () => {
    const two = answerPractice(answerPractice(startPractice(set), 2, '9').state, 2, '7');
    expect(two.verdict.next).not.toMatch(/every option|每个选项/);
  });
});
