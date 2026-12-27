import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { explainPrompt, practicePrompt } from './prompts';

const FIRST_STEP = 'For a maths hint, start at the first step she still needs. In a word problem, ask what the parts are and whether to add or subtract before asking how to split a number. With two calculations, ask how to start the first one. If the step is not obvious, such as taking half of the difference, ask why before asking her to do it. The hint is one short question, never the answer.';
const items = [{ question: 'pick a word', student: 'wrong', correct: 'right', options: ['wrong', 'right'] }];
const source = { skill: 'read a word', count: 3, question: 'pick a word', student: 'wrong', correct: 'right', requirements: 'no options' };

it('HINT: both maths prompts ask the same first-step question without giving the answer', () => {
  expect(explainPrompt('math', items)).toContain(FIRST_STEP);
  expect(practicePrompt({ subject: 'math', ...source })).toContain(FIRST_STEP);
});

it('HINT: the maths practice example is one story, and its good hint starts with choosing the calculation', () => {
  const maths = practicePrompt({ subject: 'math', ...source });
  expect(maths).toContain('(5 birds, 3 fly away: not "5-3=2，还剩 2 只", but "飞走了，要用加法还是减法？")');
  expect(maths).not.toContain('先算多几个，再分一半？');
});

// Byte digests from git show origin/main:backend/src/brain/prompts.ts at the T156 merge base.
it('HINT: explain and practice prompts for 语文 and English are byte-for-byte unchanged', () => {
  const prompts = (['chinese', 'english'] as const).flatMap((subject) => [
    explainPrompt(subject, items), practicePrompt({ subject, ...source }),
  ]);
  expect(prompts.map((p) => createHash('sha256').update(p).digest('hex'))).toEqual([
    'a338e63cc3a0207acef1cdd03822d85affb249adc3312fbdcf1edee3dbec0ad6',
    '6ebf50e0dea00c9f59f8c778985a96ff36c742f89c93f17730a67821d811a42e',
    '35798fe2cd776422140d6c47649b98ac216cbf817069ad89209eacd8e8ea5ad5',
    '5365e929652a971a5e2096b69dd8cc79b6d5b184835c29eeddc6614c7cb4eb2f',
  ]);
});
