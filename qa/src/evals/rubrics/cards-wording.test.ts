// The words of the first cards, and what their fingerprint counts.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { fingerprintOf, readCards } from './cards';

const load = () => readCards(readFileSync(new URL('../../../evals/rubrics/cards.yaml', import.meta.url), 'utf8'), 'cards.yaml');

it('CARDS: the wording is plan B\'s, including text with # : and quotes', () => {
  const [method, leak, , letter] = load();
  expect(method.question).toBe('Does an explanation that crosses ten go through ten?');
  expect(method.examples.fail_borderline).toBe('16 − 8 ○ 9: “16 − 8 = 8，8 比 9 小。” It is correct, but does not show how to get 8.');
  expect(leak.examples.fail).toBe('“答案是 13。”');
  expect(letter.not_applicable).toBe('“How are ____?”, where “you” is the real answer.');
});

it('CARDS: the fingerprint ignores key order and line wrapping, and not the words', () => {
  const card = { id: 'a', ignore: 'tone and length', examples: { pass: 'p', fail: 'f' } };
  const same = { examples: { fail: 'f', pass: 'p' }, ignore: 'tone and\n  length ', id: 'a', history: [1] };
  expect(fingerprintOf(same)).toBe(fingerprintOf(card));
  expect(fingerprintOf({ ...card, ignore: 'tone' })).not.toBe(fingerprintOf(card));
});
