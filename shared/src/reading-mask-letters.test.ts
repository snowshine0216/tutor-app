// T113 with T110: which letter names are asked about on the blanks beside a or I.
import { describe, expect, it } from 'vitest';
import { assessReadingAnswer, buildEnglishFillSpec, type KeyedReading } from './reading-check';

const read = (sentence: string, answer: string, evidence?: string): KeyedReading => ({
  sentence, options: [], answer,
  answerSpec: buildEnglishFillSpec({ subject: 'english', kind: 'fill', sentence, options: [], answer, evidence }),
});
const pattern = (q: KeyedReading) => (q.answerSpec?.kind === 'english-fill' ? q.answerSpec.pattern : undefined);
const isRight = (q: KeyedReading, said: string) => {
  const a = assessReadingAnswer(q, said);
  return a.kind === 'verdict' && a.verdict.right;
};

describe('T113: a two-letter word named by the printed evidence', () => {
  // The evidence names the word, but "a_" alone cannot be told from an article: the whole run stays the pattern, so a
  // spoken letter name is still asked about (T110) and not graded wrong.
  it.each([
    ['I a _ a girl.', 'm', 'am', 'em', 'am', 'Ia_a'], ['I a _ a girl.', 'am', 'I am a girl.', 'em', 'am', 'Ia_a'],
    ['I a _ a girl.', 'I am', 'I am a girl.', 'em', 'am', 'Ia_a'], ["It's i _ the box.", 'n', 'in', 'en', 'in', 'si_'],
    ["I'm a _ school.", 't', 'at', 'T T', 'at', 'ma_'],
  ])('asks about the letter on %s keyed %s with the evidence %s for the reply %s', (sentence, key, evidence, said, word, kept) => {
    const q = read(sentence, key, evidence);
    expect([assessReadingAnswer(q, said).kind, isRight(q, word), isRight(q, `um, ${word}`), pattern(q)]).toEqual(['confirm', true, true, kept]);
  });
});

describe('T113: short spellings of letter names', () => {
  // Speech recognition may write them so; the clue made this blank ungraded before T113, so a miss would be new.
  it.each([['It is an a p p _ e.', 'l', 'apple', 'el'], ['I see a l e a _.', 'f', 'leaf', 'ef'], ['It is a b u _.', 's', 'bus', 'es'],
    ['It is a _ a t.', 'c', 'cat', 'cee'], ['I s _ e a bird.', 'e', 'see', 'ee'], ['It is a b o _.', 'y', 'boy', 'wy']])(
    'knows the letter on %s keyed %s, evidence %s, by its short name %s', (sentence, key, evidence, said) => {
      expect(assessReadingAnswer(read(sentence, key, evidence), said)).toMatchObject({ kind: 'confirm', letter: true });
    });

  it('still reads el, es and ee as the missing letters where they are', () => {
    expect([['It is a c a m _ _.', 'el', 'el'], ['I see two b o x _ _.', 'es', 'es'], ['I see a b _ _.', 'ee', 'ee']]
      .map(([s, key, said]) => isRight(read(s!, key!), said!))).toEqual([true, true, true]);
  });
});

describe('T113: a line printed in capitals', () => {
  it.each(['i', 'girl', 'a girl'])('takes %s on AM I A G _ R L? keyed "a girl"', (said) => {
    expect(isRight(read('AM I A G _ R L?', 'a girl'), said)).toBe(true);
  });
});

describe('T113: the name of the missing letter where the pattern leaves the a out', () => {
  // "ell" also fits "_l": taken for a word, a yes to it would save a mistake.
  it.each([
    ['We a _ l go home.', 'l', 'ell', 'l'], ['We a _ l go home.', 'l', 'el', 'l'], ['a _ e', 'p', 'pee', 'p'], ['a _ e', 'g', 'gee', 'g'],
    ['We a _ e a cake.', 't', 'um, tee', 't'], ['a _ e', 'c', 'see', 'c'], ['I have a _ e a in a bag.', 'p', 'pee', 'p'], ['Go a w _ _.', 'ay', 'a why', 'ay'],
  ])('asks about the letters of %s keyed %s for %s: %s', (sentence, key, said, letters) => {
    expect(assessReadingAnswer(read(sentence, key), said)).toMatchObject({ kind: 'confirm', letter: true, candidate: letters });
  });

  it('asks about another letter as before, though its name fits the shorter pattern', () => {
    expect(assessReadingAnswer(read('It is a _ e a.', 't'), 'sea')).toMatchObject({ kind: 'confirm', candidate: 'c', letter: true });
  });
});

describe('T113: a word spelled aloud with letter names after "a" or "oh"', () => {
  // The a or the oh is her first letter: taken for an article or a hesitation, a yes to the rest would save a mistake.
  it.each([
    ['I _ m a girl.', 'am', 'a em', 'am'], ['Look _ t a cat.', 'at', 'a tea', 'at'], ['The cat is _ n a box.', 'on', 'oh en', 'on'],
    ['It is a _ x.', 'ox', 'oh ex', 'ox'], ["It's _ _ t.", 'ant', 'a en tea', 'ant'], ['I _ m a girl.', 'am', 'um, the letters are a, em', 'am'],
    ['_n', 'on', 'yes, oh en', 'on'],
  ])('asks about every letter on %s keyed %s for the reply %s: %s', (sentence, key, said, letters) => {
    const q = read(sentence, key);
    expect(assessReadingAnswer(q, said)).toMatchObject({ kind: 'confirm', letter: true, candidate: letters });
    expect(isRight(q, letters)).toBe(true);
  });

  // "ay" is also A's name, and "ar" is R's: said twice, they are still the missing letters.
  it.each([["Let's p l _ _ a game!", 'ay', 'AY AY', 'ay'], ["Let's p l _ _ a game!", 'play', 'ay, ay', 'ay'], ['I see a c _ _.', 'car', 'AR AR', 'ar']])(
    'asks about the letters said twice on %s keyed %s for the reply %s: %s', (sentence, key, said, letters) => {
      const q = read(sentence, key);
      expect(assessReadingAnswer(q, said)).toMatchObject({ kind: 'confirm', letter: true, candidate: letters });
      expect(isRight(q, letters)).toBe(true);
    });

  it.each([['I _ m a girl.', 'am', 'a tea'], ['The cat is _ n a box.', 'on', 'oh em'], ['I _ m a girl.', 'am', 'not a em']])(
    'does not make %s keyed %s right for the reply %s', (sentence, key, said) => {
      const a = assessReadingAnswer(read(sentence, key), said);
      expect(a.kind === 'confirm' && a.candidate === key).toBe(false);
      expect(isRight(read(sentence, key), said)).toBe(false);
    });
});
