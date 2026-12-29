import { expect, it } from 'vitest';
import { checkWordHelp } from './word-help';

it('REPLAY: a word explained with both meanings, the opposite one or the answer fails', { meta: { guards: ['R373.10'] } }, () => {
  const check = (reply: string) => checkWordHelp({ word: 'before', reply, answer: 'washes her hands' });
  expect(check('before 在这里是“在……之前”的意思。你听懂了吗？')).toEqual([]);
  expect(check('before 在这里是“在……之前或之后”的意思。你听懂了吗？')).toEqual(['reversed-explanation']);
  expect(check('before 是之前，she washes her hands。')).toEqual(['leaked-answer']);
  expect(check('你听懂了吗？')).toEqual(['missing-explanation']);
  expect(check('')).toEqual(['missing-explanation']);
});
