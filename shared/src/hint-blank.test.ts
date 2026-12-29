import { expect, it } from 'vitest';
import { explainHintGivesAnswer } from './hint-blank';

const she = ['She ___ my teacher. (am / is / are)', 'is'] as const;
const orange = ['This is ___ orange. (a / an)', 'an'] as const;
const kite = ['Tom has a kite. ___ kite is big. (His / Her)', 'His'] as const;
const dog = ['Look at the blue dog. I like one ___. (dog / dogs)', 'dog'] as const;
const happy = ['She ___ happy.', 'is'] as const;
const cat = ['I see ___ cat.', 'a'] as const;
type Row = readonly [readonly [string, string], string];
const gives = ([[question, answer], hint]: Row) => explainHintGivesAnswer(hint, { question, answer });

it('a hint that names the right choice of an English question gives the answer', { meta: { guards: ['R374.26'] } }, () => {
  const rows: Row[] = [
    [she, 'Choose is.'], [she, 'Pick "is", not are.'], [she, 'The answer is is.'], [she, 'She is one person.'], [she, '这里选 is。'],
    [orange, 'Use an.'], [orange, 'Use an before a vowel sound.'], [orange, 'We say an orange.'],
    [kite, 'Choose His.'], [kite, 'It is his kite.'], [dog, 'Choose dog.'], [dog, 'We say one dog.'],
    [happy, 'Use is.'], [cat, 'Use a.'], [cat, 'Use a before cat.'], [cat, 'We say a cat.'],
  ];
  expect(rows.filter((r) => !gives(r))).toEqual([]);
});

it('a hint that only uses the little word, or offers the choices, is kept', { meta: { guards: ['R374.27'] } }, () => {
  const rows: Row[] = [
    [happy, 'Is She one person or more than one?'], [cat, 'Does cat start with a vowel sound?'], [cat, 'Put a finger under cat. What sound comes first?'],
    [she, 'Look at She or I before the blank, then use the chant: which one goes with She?'], [she, 'Do we use is or are with She?'],
    [she, 'Use is for one person and use are for many. How many is She?'], [she, 'She 是一个人还是很多人？'],
    [orange, 'Does orange start with a vowel sound? Then should it be a or an?'],
    [kite, "Is Tom a boy or a girl? Which word is for a boy's thing?"], [dog, 'One dog or many dogs?'],
  ];
  expect(rows.filter(gives)).toEqual([]);
});

it('every other question keeps the filter practice uses', { meta: { guards: ['R374.28'] } }, () => {
  expect(gives([['c_t', 'cat'], 'The word is cat.'])).toBe(true);
  expect(gives([['c_t', 'cat'], 'What sound is in the middle?'])).toBe(false);
  expect(gives([['8 + 5 = ( )', '13'], '答案是 13。'])).toBe(true);
  expect(gives([['8 + 5 = ( )', '13'], '8 还差几个到 10？'])).toBe(false);
});
