import { describe, expect, it } from 'vitest';
import { session } from './letter-session';

const SPELLED = [
  ['It is a b _ y.', 'o', 'bee oh why', 'B, O, Y'], ['I am hap__.', 'py', 'pea why', 'P, Y'],
  ['It is a a _ t.', 'art', 'a ar t', 'A, R, T'], ['It is a j _ _ p.', 'jump', 'jay you em pea', 'J, U, M, P'],
  ['I _ m a girl.', 'am', 'a em', 'A, M'], ['I _ m a girl.', 'a', 'a em', 'A, M'], ['The cat is _ n a box.', 'on', 'oh en', 'O, N'],
  ['Look _ t a cat.', 'at', 'a tea', 'A, T'], ["It's _ _ t.", 'ant', 'a en tea', 'A, N, T'], ['It is a b u _.', 'bus', 'be you ess', 'B, U, S'],
] as const;

describe('T113: the question about every letter of a spelled word', () => {
  it.each(SPELLED.flatMap((row) => ['', 'yes, ', 'um, ', 'yes, the letters are '].map((lead) => [...row, lead] as const)))(
    'takes the same letters as a yes on %s keyed %s: %s (%s), after "%s"', (sentence, key, spelled, letters, lead) => {
      const s = session(sentence, key);
      expect(s.say(spelled)).toContain(letters);
      expect(s.say(lead + spelled)).toContain('is right');
      expect(s.saved).toEqual([true]);
    });

  it.each(SPELLED.flatMap((row) => ['no, ', 'not '].map((lead) => [...row, lead] as const)))(
    'takes the letters back on %s keyed %s: %s (%s), after "%s"', (sentence, key, spelled, _letters, lead) => {
      const s = session(sentence, key);
      s.say(spelled);
      s.say(lead + spelled);
      s.say('yes');
      expect(s.saved).toEqual([]);
    });
});

describe('T113: a question or a late no after a spelled word', () => {
  // "a ar t?" is right on its own, as it was before T113.
  it.each(SPELLED.filter(([, , spelled]) => spelled !== 'a ar t'))('asks again on %s keyed %s when she asks %s? (%s), and a yes is right', (sentence, key, spelled, letters) => {
    const s = session(sentence, key);
    s.say(spelled);
    expect(s.say(`${spelled}?`)).toContain(letters);
    expect(s.saved).toEqual([]);
    expect(s.say('yes')).toContain('is right');
  });

  it.each(SPELLED)('takes the letters back on %s keyed %s after %s (%s) and no', (sentence, key, spelled) => {
    const s = session(sentence, key);
    s.say(spelled);
    s.say(`${spelled}, no`);
    s.say('yes');
    expect(s.saved).toEqual([]);
  });
});

describe('T113: the letters asked about, said again', () => {
  it.each([['Is it a a _ _?', 'rm', 'a ar m', 'R, M'], ["It's a a _ _.", 'rm', 'the letters are a ar em', 'R, M']])(
    'is a yes on %s keyed %s for %s, though it asked about fewer letters (%s)', (sentence, key, said, letters) => {
      const s = session(sentence, key);
      expect(s.say(said)).toContain(letters);
      expect(s.say(said)).toContain('is right');
      expect(s.saved).toEqual([true]);
    });

  it.each([['I _ _ e a girl.', 'se', 'ess ee', 'no, S E'], ['Is it a c__?', 'cat', '是 ay t', 'no, A T'], ['This is a b__.', 'bag', 'yes, ag, bag', 'no, A G']])(
    'is right as before after a no on %s keyed %s: %s, then %s', (sentence, key, first, then) => {
      const s = session(sentence, key);
      s.say(first);
      expect(s.say(then)).toContain('is right');
      expect(s.saved).toEqual([true]);
    });
});

describe('T113: regressions found at 4a9eaee', () => {
  const WITH_O = [['This is a do_.', 'g', 'dog', 'D O G, dog'], ['This is a do_.', 'g', 'dog', 'dee oh gee'], ['It is a b _ y.', 'y', 'boy', 'bee oh why'],
    ['It is a li_n.', 'o', 'lion', 'el eye oh en']] as const;
  it.each(WITH_O.flatMap((row) => ['Oh, yes!', 'oh yeah', 'oh, right', 'oh 对'].map((yes) => [...row, yes] as const)))(
    'never saves a mistake on %s keyed %s (%s) for %s, then %s and yes', (sentence, key, word, spelled, yes) => {
      const s = session(sentence, key, [word]);
      s.say(spelled);
      s.say(yes);
      s.say('yes');
      expect(s.saved).not.toContain(false);
    });

  it.each([['It is a c _ t.', 'cat', 'see-ay-tea', 'C, A, T'], ['I _ m a girl.', 'am', 'a-em', 'A, M'], ['It is a b u _.', 'bus', 'be-U-S', 'B, U, S'],
    ['It is a p _ g.', 'pig', 'pea-eye-gee', 'P, I, G'], ['I am hap__.', 'py', 'pea-why', 'P, Y'],
    ['I _ m a girl.', 'am.', 'a em', 'A, M']])(
    'asks about all the letters on %s keyed %s for %s (%s), and they are a yes when said again', (sentence, key, said, letters) => {
      const [first, second] = [session(sentence, key), session(sentence, key)];
      expect(first.say(said)).toContain(letters);
      first.say('yes');
      second.say(said);
      second.say(said);
      expect([first.saved, second.saved]).toEqual([[true], [true]]);
    });

  it.each([['This is a b__.', 'us', 'bus', 'you ess', 'U S'], ['I see a b _ _ d.', 'ir', 'bird', 'eye ar', 'I R'], ['This is a c_t.', 'a', 'cat', 'see ay tea', 'C A T']])(
    'records the right letters from the checker on %s keyed %s (%s): %s, then %s', async (sentence, key, word, first, then) => {
      const s = session(sentence, key, [word]);
      await s.check(first);
      expect(s.saved).toEqual([]);
      await s.check(then);
      expect(s.saved).toEqual([true]);
    });

  it.each([['The b__d is big.', 'ir', 'bird', 'eye ar', 'I R?'], ['It is a a _ t.', 'art', 'art', 'a ar t', 'a ar t?']])(
    'is right on its own with a question mark, as before, on %s keyed %s (%s): %s, then %s', (sentence, key, word, first, then) => {
      const s = session(sentence, key, [word]);
      s.say(first);
      expect(s.say(then)).toContain('is right');
    });
});

describe('T113: another reply while a whole spelled word is asked about', () => {
  it.each([['This is a do_.', 'g', 'dog', 'dee oh gee', 'bee'], ['We a_l go home.', 'all', 'all', 'ay l l', 'yes, oh'], ['Am I a _ _ b y?', 'ba', 'baby', 'bee ay bee why', 'C D']])(
    'saves no mistake on %s keyed %s (%s) for %s, then %s and yes', (sentence, key, word, spelled, then) => {
      const s = session(sentence, key, [word]);
      s.say(spelled);
      expect(s.say(then)).toContain('missing?');
      s.say('yes');
      expect(s.saved).toEqual([]);
    });

  it.each([['Am I a j u _ p?', 'm', 'jay you em pea', 'em?'], ['It is an e _ g.', 'g', 'ee g g', 'gee?'], ['This is a do_.', 'g', 'dee oh gee', 'no, gee'],
    ['This is a c_t.', 'a', 'see ay tea', 'letters ay next']])(
    'asks about the right letter on %s keyed %s for %s, then %s', (sentence, key, spelled, then) => {
      const s = session(sentence, key);
      s.say(spelled);
      expect(s.say(then)).toContain(`the letter "${key.toUpperCase()}"`);
      s.say('yes');
      expect(s.saved).toEqual([true]);
    });
});

describe('T113: small talk while the right letters are asked about', () => {
  it.each([['My name is T o _.', 'm', 'Tom', 'M, Tom', 'why'], ['It is a _ n t.', 'a', 'ant', 'ay, ant', 'why'],
    ['This is a b _ _ d.', 'ir', 'bird', 'ir, bird', 'okay, you are right'], ['I l _ _ e a cat.', 'ik', 'like', 'eye kay, like', 'I see']])(
    'asks the same again on %s keyed %s (%s): %s, then %s', (sentence, key, word, first, then) => {
      const s = session(sentence, key, [word]);
      const question = s.say(first);
      expect(question).toContain('Do you mean the letter');
      expect(s.say(then)).toBe(question);
      s.say('yes');
      expect(s.saved).toEqual([true]);
    });
});

describe('T113: the missing letters and the word in one reply', () => {
  it.each([['Can I s _ _?', 'ee', 'ee, see', 'E, E'], ['What can I s _ _?', 'see', 'ee, see', 'E, E'], ['Can I s _ _?', 'ee', 'E E, see', 'E, E'],
    ['I see the m _ _ n.', 'oo', 'O O, moon', 'O, O'], ['It is a b _ y.', 'o', 'bee oh why, boy', 'B, O, Y']])(
    'asks about the letters on %s keyed %s for the reply %s, and a yes is right', (sentence, key, said, letters) => {
      const s = session(sentence, key);
      expect(s.say(said)).toContain(letters);
      expect(s.say('yes')).toContain('is right');
      expect(s.saved).toEqual([true]);
    });
});

describe('T113: um where the missing letters are um', () => {
  it.each([['It is a d r _ _.', 'drum', 'um, drum'], ['Can I j _ _ p?', 'jump', 'um, jump'], ['Can I j _ _ p?', 'um', 'um, jump'], ['It is a d r _ _.', 'drum', 'it is um, drum'], ['It is a m _ _.', 'mum', 'no, um, mum'], ['It is a m _ _.', 'mum', 'um, um, mum']])(
    'is a hesitation before the word on %s keyed %s: %s', (sentence, key, said) => {
      const s = session(sentence, key);
      expect(s.say(said)).toContain('is right');
      expect(s.saved).toEqual([true]);
    });

  it('is still the answer on its own', () => {
    const s = session('It is a d r _ _.', 'drum');
    s.say('um');
    expect(s.saved).toEqual([true]);
  });
});

describe('T113: a new letter while another one is asked about', () => {
  it.each([['We a _ l go home.', 'l', 'ell'], ['We a _ e a cake.', 't', 'tee'], ['a _ e', 'p', 'pee']])(
    'asks about it on %s keyed %s for %s, though the word fits the print', (sentence, key, named) => {
      const s = session(sentence, key);
      expect(s.say('um, b')).toBe('Do you mean the letter "B"?');
      expect(s.say(named)).toBe(`Do you mean the letter "${key.toUpperCase()}"?`);
      s.say('yes');
      expect(s.saved).toEqual([true]);
    });
});
