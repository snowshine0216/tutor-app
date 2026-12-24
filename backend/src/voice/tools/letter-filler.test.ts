import { describe, expect, it } from 'vitest';
import { session } from './letter-session';

describe('T113: filler words around spelled letters', () => {
  it.each([['I _ m a girl.', 'am', 'a', 'letter A, letter M', 'A, M'], ['Look _ t a cat.', 'at', 'at', 'letter A, letter T', 'A, T'], ['I _ m a girl.', 'am', 'am', 'A，M，老师', 'A, M'],
    ['It is a c _ t.', 'cat', 'cat', 'see ay tea，老师', 'C, A, T'], ['It is a c _ t.', 'cat', 'cat', 'C、A、T，老师', 'C, A, T'], ['It is a c _ t.', 'cat', 'cat', '字母 C，字母 A，字母 T', 'C, A, T'],
    ['It is a c _ t.', 'a', 'cat', 'letter C, letter A, letter T', 'C, A, T'], ['It is a c _ t.', 'cat', 'cat', 'see ay tea, teacher', 'C, A, T'],
    ['Look _ t a cat.', 'at', 'at', 'the letters are letter A, letter T', 'A, T'], ['It is a c _ t.', 'cat', 'cat', 'the letters are see ay tea 老师', 'C, A, T'],
    ['It is a c _ t.', 'cat', 'cat', 'the letters are 字母 see，字母 ay，字母 tea', 'C, A, T'], ['The cat is _ n a box.', 'on', 'on', 'oh-en, um', 'O, N']])(
    'asks about every letter on %s keyed %s (%s) for %s (%s), and a yes or the same again is right', (sentence, key, word, said, letters) => {
      const [first, second] = [session(sentence, key, [word]), session(sentence, key, [word])];
      expect(first.say(said)).toContain(letters);
      first.say('yes');
      second.say(said);
      second.say(said);
      expect([first.saved, second.saved]).toEqual([[true], [true]]);
    });
});

describe('T113: a hyphenated word said again', () => {
  it.each([['The cat is o _ a box.', 'on', 'oh-en'], ['I a _ a girl.', 'am', 'A-em'], ['It is a o _.', 'ox', 'oh-ex']])('is a yes on %s keyed %s for %s', async (sentence, key, said) => {
    const [spoken, checked] = [session(sentence, key), session(sentence, key)];
    spoken.say(said);
    spoken.say(said);
    checked.say(said);
    await checked.check(said);
    checked.say('yes');
    expect([spoken.saved, checked.saved]).toEqual([[true], [true]]);
  });
});

describe('T113: right answers beside a whole spelled word', () => {
  it.each([['s o _ p', 'u', 'soup', 'ess oh you pea', 'no, U'], ['I am hap__.', 'happy', 'py', 'aitch ay pea pea why', 'no, py'], ['It is a c _ t.', 'cat', 'cat', 'see ay tea', 'no, c a t']])(
    'is right at once on %s keyed %s (%s) for %s, then %s', (sentence, key, word, spelled, then) => {
      const s = session(sentence, key, [word]);
      s.say(spelled);
      expect(s.say(then)).toContain('is right');
    });

  it('asks about the word again when she names it with other words between', () => {
    const s = session('It is a c _ t.', 'cat');
    s.say('see ay tea');
    expect(s.say('C 和 A 和 T 老师')).toContain('C, A, T');
    s.say('yes');
    expect(s.saved).toEqual([true]);
  });
});

describe('T113: the letters asked about, from the checker with 下一题 after them', () => {
  it('stay asked about', async () => {
    const s = session('It is a c _ t.', 'cat');
    s.say('see ay tea');
    await s.check('字母 C，字母 A，字母 T，下一题');
    s.say('yes');
    expect(s.saved).toEqual([true]);
  });
});

describe('T113: letter names apart with spaced or mixed hyphens', () => {
  it.each([["It's a _ _ t.", 'ant', 'an', 'a - en - tea', 'A, N, T'], ["It's a _ _ t.", 'ant', 'an', 'a en-tea', 'A, N, T'], ['I _ m a girl.', 'am', 'a', 'a -em', 'A, M'],
    ['I _ m a girl.', 'am', 'a', 'a - em', 'A, M'], ['It is a c _ t.', 'cat', 'cat', 'see - ay - tea', 'C, A, T'], ['It is a c _ t.', 'cat', 'cat', 'see-ay tea', 'C, A, T'],
    ["It's a _ _ d.", 'add', 'add', 'A - dee - dee', 'A, D, D'], ['The cat is _ n a box.', 'on', 'on', 'oh – en', 'O, N'], ['It is a c _ t.', 'cat', 'cat', 'letter see - letter ay - letter tea', 'C, A, T']])(
    'asks about every letter on %s keyed %s (%s) for %s (%s), and a yes, the same again or the checker is right', async (sentence, key, word, said, letters) => {
      const [first, second, third] = [1, 2, 3].map(() => session(sentence, key, [word])) as [ReturnType<typeof session>, ReturnType<typeof session>, ReturnType<typeof session>];
      expect(first.say(said)).toContain(letters);
      first.say('yes');
      second.say(said);
      second.say(said);
      await third.check(said);
      third.say('yes');
      expect([first.saved, second.saved, third.saved]).toEqual([[true], [true], [true]]);
    });
});
