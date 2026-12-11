import { describe, expect, it } from 'vitest';
import { explainPrompt, practicePrompt } from '../../../backend/src/brain/prompts';
import { appCases, explainSourceOf, practiceSourceOf, skillCases, syntheticExplainCases } from './practice-cases';
import type { Truth } from './truth';

describe('practiceSourceOf / explainSourceOf: what the app asked, read back from the prompt it sent', () => {
  it('reads the subject and skill of a practice prompt, with or without her mistakes', () => {
    expect(practiceSourceOf(practicePrompt({ subject: 'math', skill: '20以内的进位加法' }))).toEqual({ subject: 'math', skill: '20以内的进位加法' });
    expect(practiceSourceOf(practicePrompt({ subject: 'english', skill: '颜色 Colours', question: 'red', student: 'rad', correct: 'red' })))
      .toEqual({ subject: 'english', skill: '颜色 Colours' });
    expect(practiceSourceOf('something else')).toBeNull();
  });

  it('reads the subject and the items of an explain prompt', () => {
    const items = [{ question: '19 - 7 = ___', student: '11', correct: '12' }, { question: '8 ○ 5', student: '', correct: '>', part: '答' }];
    expect(explainSourceOf(explainPrompt('math', items))).toEqual({ subject: 'math', items });
    expect(explainSourceOf('nope')).toBeNull();
  });
});

describe('appCases: the practice and explain calls the app recorded (read-only, never committed)', () => {
  const row = (purpose: string, prompt: string, reply?: string) =>
    ({ id: 1, model: 'deepseek-flash', effort: 'low', purpose, meta: JSON.stringify({ prompt, ...(reply === undefined ? {} : { reply }) }) });

  it('keeps the calls with a prompt it can read and a reply', () => {
    const p = practicePrompt({ subject: 'math', skill: '比大小（>、<、=）' });
    const cases = appCases([row('practice', p, '{"items":[]}'), row('practice', p), row('explain', 'garbled', '{}'), row('grade', p, '{}')]);
    expect(cases.cases).toEqual([{ id: 'app-1', kind: 'practice', model: 'deepseek-flash', effort: 'low', practice: { subject: 'math', skill: '比大小（>、<、=）' }, raw: '{"items":[]}' }]);
    expect(cases.skipped).toBe(2);
  });
});

describe('live sources: skills × sets, and the wrong answers of the synthetic sheets', () => {
  it('one practice source per skill and set', () => {
    expect(skillCases('math', ['5以内的加减法', '找规律'], 2).map((c) => c.id)).toEqual(['5以内的加减法#1', '5以内的加减法#2', '找规律#1', '找规律#2']);
  });

  it('explains the wrong and blank maths answers of a synthetic sheet, the correct answer from the calculator', () => {
    const t = {
      case: 's01', subject: 'math', image: 's01.png', title: 't', tags: [], skipped: [],
      items: [
        { n: 1, question: '8 + 5 =', answer: '13', mark: 'right', check: { kind: 'arith', expr: '8+5' } },
        { n: 2, question: '7 + 6 =', answer: '12', mark: 'wrong', check: { kind: 'arith', expr: '7+6' } },
        { n: 3, question: '9 + 9 =', answer: '', mark: 'blank', check: { kind: 'arith', expr: '9+9' } },
        { n: 4, part: '算式', question: '小猫', answer: '9-3=5', mark: 'wrong', check: { kind: 'equation' } },
      ],
    } as Truth;
    expect(syntheticExplainCases([t])).toEqual([{ id: 's01', subject: 'math', items: [
      { question: '7 + 6 =', student: '12', correct: '13' }, { question: '9 + 9 =', student: '', correct: '18' },
    ] }]);
  });
});
