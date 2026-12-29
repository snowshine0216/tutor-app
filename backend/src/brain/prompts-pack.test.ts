import { describe, expect, it } from 'vitest';
import { GRADE_1, resolveProfile, type GradePack } from '@tutor/shared';
import { practicePrompt } from './prompts';

describe('practice prompt grade pack rule', () => {
  it('reads the practice maths answer rule from the active grade pack', { meta: { guards: ['R364.17'] } }, () => {
    const pack: GradePack = { ...GRADE_1, id: 'g-test', mathAnswerRule: 'TEST_MATH_ANSWER_RULE' };
    const p = practicePrompt({ subject: 'math', skill: 's' }, { profile: resolveProfile().profile, pack });
    expect(p).toContain('TEST_MATH_ANSWER_RULE');
    expect(p).not.toContain(GRADE_1.mathAnswerRule);
  });
});
