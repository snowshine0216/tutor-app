import { expect, it } from 'vitest';
import { printProblems } from './practice-print';

const a4 = 'Page 1 size: 594.96 x 841.92 pts (A4)\nPage 2 size: 594.96 x 841.92 pts (A4)';
const questions = '1 9+1= 2 +2=12 3 7+6= 4 7+=20 5 从9开始向前走7步 6 小猫钓了';
const key = '答案（给爸爸妈妈） 1. 10 2. 10 3. 13 4. 13 5. 16 6. 14';
it('T57 X12-13: two pages alone cannot prove A4 or that the key is separate', () => {
  expect(printProblems(a4, questions + '\f' + key + '\f')).toEqual([]);
  expect(printProblems(a4.replace('A4', 'letter'), questions + '\f' + key)).toContain('page size');
  expect(printProblems(a4, key + '\f' + questions)).toContain('questions');
  expect(printProblems(a4, questions + key + '\f' + key)).toContain('answer key');
  expect(printProblems(a4, questions + '\f' + key.slice(0, -3))).toContain('answer key');
});
