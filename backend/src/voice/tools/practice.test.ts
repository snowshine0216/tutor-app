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
});
