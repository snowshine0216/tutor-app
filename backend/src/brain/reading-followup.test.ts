import { expect, it } from 'vitest';
import { readingIntent } from './reading-followup';

it('keeps explanation requests distinct from checking a guess', { meta: { guards: ['R373.6'] } }, () => {
  const options = ['a. am', 'b. is', 'c. are'];
  for (const question of ['why is it is?', 'when do I use am', 'am 和 is 有什么区别', 'before 怎么读']) {
    expect(readingIntent(question, options), question).toBe('help');
  }
  expect(readingIntent('is it grandfather?', options)).toBe('check');
  expect(readingIntent('is it grandfather', options)).toBe('check');
});
