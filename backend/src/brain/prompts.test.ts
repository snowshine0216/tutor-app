import { describe, it, expect } from 'vitest';
import { gradePrompt, practicePrompt, regradePrompt } from './prompts';

describe('prompts (ported from reference/prototype.html)', () => {
  it('grade prompt asks for JSON, read_confidence and the check spec', () => {
    const p = gradePrompt('auto');
    expect(p).toContain('read_confidence');
    expect(p).toContain('"kind":"arith"');
    expect(p).toContain('decide from the photo');
  });
  it('practice prompt targets the mistake when given', () => {
    const p = practicePrompt({ subject: 'math', skill: '20以内的进位加法', question: '8 + 5 =', student: '12', correct: '13' });
    expect(p).toContain('They just got this wrong: "8 + 5 ="');
  });
  it('regrade prompt embeds the corrected answers', () => {
    expect(regradePrompt([{ n: 3, question: 'c_t', answer: 'cat' }])).toContain('"answer":"cat"');
  });
});
