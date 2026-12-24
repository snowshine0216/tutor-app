import { describe, expect, it } from 'vitest';
import { assessReadingAnswer, buildEnglishFillSpec, type KeyedReading } from './reading-check';

const read = (sentence: string, answer: string, evidence?: string): KeyedReading => ({
  sentence, options: [], answer,
  answerSpec: buildEnglishFillSpec({ subject: 'english', kind: 'fill', sentence, options: [], answer, evidence }),
});
const forms = (q: KeyedReading) => (q.answerSpec?.kind === 'english-fill' ? [...q.answerSpec.accepted].sort() : []);
const pattern = (q: KeyedReading) => (q.answerSpec?.kind === 'english-fill' ? q.answerSpec.pattern : undefined);
const isRight = (q: KeyedReading, said: string) => {
  const a = assessReadingAnswer(q, said);
  return a.kind === 'verdict' && a.verdict.right;
};

// sentence, the whole word, the missing letters
const CLEAR: Array<[string, string, string]> = [
  ['It is a c _ t.', 'cat', 'a'],
  ['This is a d _ g.', 'dog', 'o'],
  ['I see a b _ r d.', 'bird', 'i'],
  ['I c _ n go.', 'can', 'a'],
  ['Can you s _ e a bird?', 'see', 'e'],
  ['I s _ e a bird.', 'see', 'e'],
  ['I have a b a _ _.', 'ball', 'll'],
  ['This is a _ a t.', 'cat', 'c'],
  ['He is a b o _.', 'boy', 'y'],
  ['I _ m a girl.', 'am', 'a'],
  ['This is a _ n t.', 'ant', 'a'],
  ['It is an a p p _ e.', 'apple', 'l'],
  ['It is a p p _ e.', 'apple', 'l'],
  ['It is a big c _ t.', 'cat', 'a'],
  ['苹果 a p p _ e', 'apple', 'l'],
  ['a p p _ e', 'apple', 'l'],
  ['I see a s e _.', 'sea', 'a'],
];

describe('T113: a or I beside a spaced word', () => {
  it.each(CLEAR)('grades the word and the letters of %s right under either key', (sentence, word, letters) => {
    for (const key of [word, letters]) {
      const q = read(sentence, key);
      expect([isRight(q, word), isRight(q, letters)]).toEqual([true, true]);
    }
  });

});

describe('T113: words that begin or end with a or I', () => {
  // Words that begin with a or I, or end with one: the article reading must not drop them.
  it.each([
    ['I see a n _ s.', 't', 'ants'], ['I have a r _ s.', 'm', 'arms'], ['I am A m _.', 'y', 'Amy'],
    ['I see a n i m _ l s.', 'a', 'animals'], ['I have a n k _ e.', 'l', 'ankle'], ['It is A u g u s _.', 't', 'August'],
    ['I n s e c _ s are small.', 't', 'insects'], ['He is a s l _ _ p.', 'ee', 'asleep'], ['He is a f r a i _.', 'd', 'afraid'],
    ['I _ e is cold.', 'c', 'ice'], ['The p _ n d a is big.', 'a', 'panda'], ['This i _ a cat.', 's', 'is'],
    ['It is i _ a box.', 'n', 'in'], ['I look a _ a cat.', 't', 'at'],
  ])('keeps the whole word and the letters of %s right', (sentence, letters, word) => {
    const q = read(sentence, letters);
    expect([isRight(q, word), isRight(q, letters)]).toEqual([true, true]);
  });

});

describe('T113: a letter after an apostrophe', () => {
  it.each([
    ["It's a c _ t.", 'a', 'cat'], ['That’s a d _ g.', 'o', 'dog'], ["He's a b _ y.", 'o', 'boy'], ["I'm a g _ r l.", 'i', 'girl'],
    ["It's a _ t.", 'a', 'at'],
  ])('leaves the letter of the contraction out of the word in %s', (sentence, letters, word) => {
    expect([isRight(read(sentence, letters), word), isRight(read(sentence, word), word)]).toEqual([true, true]);
  });

  it('keeps the reading of a contraction that leaves only one printed letter', () => {
    expect(isRight(read("He's _ _ y", 'bo'), 'bo')).toBe(true);
  });

  it.each([["It's a b _ r _.", 'bird', 'a b i r d'], ["It's a h _ u s e.", 'house', "It's a h o u s e."], ['It’s a c _ t.', 'cat', 'a c a t'],
    ["I'm a g _ r l.", 'girl', 'a g i r l']])('accepts the letters read aloud with the article on %s keyed %s', (sentence, key, said) => {
    expect([isRight(read(sentence, key), said), isRight(read(sentence, key), 'a d o g')]).toEqual([true, false]);
  });
});

describe('T113: keys and replies', () => {
  it.each(['a', 'cat'])('accepts the printed letters read aloud with the article under the key %s', (key) => {
    const q = read('It is a c _ t.', key);
    expect(['cat', 'c a t', 'a c a t', 'It is a c a t.', 'acat'].map((said) => isRight(q, said))).toEqual([true, true, true, true, true]);
  });

  it.each([['It is a c _ t.', 'a cat', 'cat'], ['I a _ a girl.', 'I am', 'am']])(
    'reads %s keyed with its article or subject', (sentence, key, word) => {
      const q = read(sentence, key);
      expect([isRight(q, word), isRight(q, key)]).toEqual([true, true]);
    });

});

describe('T113: I and a both before the word', () => {
  it.each([
    ['Am I a g _ r l?', 'girl', 'i'], ['Am I a b _ y?', 'boy', 'o'], ['Am I a d o c t _ r?', 'doctor', 'o'], ['Was I a b a _ _?', 'baby', 'by'],
  ])('keeps the word and the letters of %s right under every key', (sentence, word, letters) => {
    const spelled = `a ${word.split('').join(' ')}`;
    for (const key of [word, letters, `a ${word}`]) {
      const q = read(sentence, key);
      expect([word, letters, `a ${word}`, spelled, 'a d o g', 'dog'].map((said) => isRight(q, said))).toEqual([true, true, true, true, false, false]);
    }
  });

  it.each([["Aren't I a g _ r l?", 'girl'], ['Wasn’t I a b _ b y?', 'baby'], ['Have I a f _ _ h?', 'fish']])(
    'keeps the word of %s right when the key is a and %s', (sentence, word) => {
      const q = read(sentence, `a ${word}`);
      expect([word, `a ${word}`, `a ${word.split('').join(' ')}`, 'dog'].map((said) => isRight(q, said))).toEqual([true, true, true, false]);
    });

  // No "am" before them: the a is the word's own first letter, and only the I stands apart.
  it.each([['I a t _ a cake.', 'e', 'ate', 'at_'], ['May I a s _ a question?', 'k', 'ask', 'as_'], ['Am I a g _ r l?', 'i', 'girl', 'g_rl']])(
    'reads %s keyed %s as %s with the pattern %s', (sentence, key, word, expected) => {
      const q = read(sentence, key);
      expect([isRight(q, word), pattern(q), isRight(q, word.slice(1))]).toEqual([true, expected, false]);
    });
});

describe('T113: a or I on both sides, and long keys', () => {
  it.each([
    ['I c a t _ h a ball.', 'catch', 'I c a t c h'], ['I s _ e a bird.', 'see', 'I s e e'], ['I h a _ e a cat.', 'have', 'I h a v e'],
    ['I _ m a girl.', 'am', 'I a m'],
  ])('accepts the letters read aloud with the I before them on %s keyed %s', (sentence, key, said) => {
    expect([isRight(read(sentence, key), said), isRight(read(sentence, key), 'I r u n')]).toEqual([true, false]);
  });

  // The key is a whole sentence: fitting the rest of it into the blank would grade "dog" wrong.
  it.each([['The d o _ is big.', 'The dog is big.'], ['The c a _ is black.', 'The cat is black.'], ['I am A m _.', 'I am Amy.']])(
    'leaves %s keyed with the whole sentence ungraded, as before', (sentence, key) => {
      expect(read(sentence, key).answerSpec).toEqual({ kind: 'unresolved' });
    });
});

describe('T113: the pattern', () => {
  // The pattern is what later questions are built from: the article is left out where it can be one.
  it.each([
    ['It is a c _ t.', 'a', 'c_t'], ['a c _ t', 'a', 'c_t'], ['I s _ e a bird.', 'e', 's_e'], ['It is an a p p _ e.', 'l', 'app_e'],
    ['a p p _ e', 'l', 'app_e'], ['It is a c _ t.', 'a cat', 'c_t'], ['I see a n _ s.', 'ants', 'an_s'],
    ["It's a c _ t.", 'a', 'c_t'], ["It's a p p _ e.", 'l', 'app_e'],
    ['Look: I _ e', 'c', 'I_e'], ['I a _ a girl.', 'm', 'Ia_a'], ['I _ _ a a book.', 'sea', 'I__aa'], ['I _ e is cold.', 'c', 'I_e'], ['Yes, I c _ n.', 'a', 'c_n'],
  ])('keeps the likely pattern of %s under the key %s', (sentence, key, expected) => {
    expect(pattern(read(sentence, key))).toBe(expected);
  });

  it('puts the reading the printed evidence names first and still accepts the other', () => {
    const q = read('a c _ t', 'a', 'acat');
    expect([pattern(q), isRight(q, 'cat')]).toEqual(['ac_t', true]);
  });

});

describe('T113: nothing accepted before is lost, and wrong stays wrong', () => {
  // Main read a whole-word key as letters where an article led the run; whatever it accepted is still accepted.
  it.each([['It is a c _ t.', 'cat', 'accatt'], ['It is a _ a t.', 'cat', 'acatat'], ['a _ _ e', 'se', 'asee'], ['I _ _ e.', 'se', 'isee']])(
    'still accepts what was accepted before on %s keyed %s', (sentence, key, before) => {
      expect([isRight(read(sentence, key), key), isRight(read(sentence, key), before)]).toEqual([true, true]);
    });

  it.each([['It\'s a c _ t.', 'a', 'sacat'], ['It\'s a c _ t.', 'cat', 'saccatt']])(
    'still accepts what was accepted before on %s keyed %s', (sentence, key, before) => {
      expect(isRight(read(sentence, key), before)).toBe(true);
    });

  it('keeps a wrong word and a wrong letter wrong', () => {
    const q = read('It is a c _ t.', 'a');
    expect(['dog', 'o', 'a dog', 'cot'].map((said) => isRight(q, said))).toEqual([false, false, false, false]);
  });

  // The blank is a whole word here: the only letters in the mask are the words I and a.
  it.each([['I ____ a girl.', 'am', ['am', 'iama']], ['I ____ a cat.', 'have', ['have', 'ihavea']], ['____ I a girl?', 'am', ['am', 'amia']]])(
    'leaves %s as it was read before', (sentence, key, before) => {
      expect(forms(read(sentence, key))).toEqual(before);
    });
});
