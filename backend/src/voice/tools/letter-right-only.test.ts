import { describe, expect, it } from 'vitest';
import { session } from './letter-session';

const SCHOOL = ['I a _ at school.', 'm', 'I am at school.'] as const;
const CAT = ['It is a c _ t.', 'a', 'cat'] as const;
const DOG = ['Is _ t a dog?', 'i', 'Is it a dog?'] as const;
const PET = ['A cat i _ a pet.', 's', 'A cat is a pet.'] as const;
const AIR = ['The a i _ is cold.', 'the air', ''] as const;
const DUCK = ['It is a du_k.', 'a duck', ''] as const;

describe('T113: a wrong reply that was not graded before', () => {
  it.each([[...SCHOOL, 'em'], [...SCHOOL, 'n'], [...SCHOOL, 'um, is'], [...PET, 'eye ess'], [...PET, 'S S'], [...PET, 'es'], [...PET, 'um, is it'], [...CAT, 'dog'], [...CAT, 'o'], [...CAT, 'bee'], [...CAT, 'um, cut'],
    [...CAT, 'not a cat'], [...DOG, 'Is it a dog?'], [...AIR, 'oh, air!'], [...AIR, 'ear'], [...DUCK, 'dog'], [...DUCK, 'dock']])(
    'saves no mistake on %s keyed %s (clue %s) for %s, also after a yes, before 下一题 and from the checker', async (sentence, key, clue, said) => {
      const [spoken, moved, checked] = [1, 2, 3].map(() => session(sentence, key, [], clue)) as [ReturnType<typeof session>, ReturnType<typeof session>, ReturnType<typeof session>];
      spoken.say(said);
      spoken.say('yes');
      moved.say(`${said}，下一题`);
      await checked.check(said);
      checked.say('yes');
      expect([spoken.saved, moved.saved, checked.saved].flat()).not.toContain(false);
    });

  it.each([[...SCHOOL, 'm'], [...SCHOOL, 'am'], [...PET, 's'], [...PET, 'is'], [...CAT, 'a'], [...CAT, 'cat'], [...CAT, 'a cat'], [...DOG, 'i'], [...DOG, 'it'], [...AIR, 'air'], [...AIR, 'the air'], [...DUCK, 'duck']])(
    'still records the right answer on %s keyed %s (clue %s) for %s', (sentence, key, clue, said) => {
      const s = session(sentence, key, [], clue);
      s.say(said);
      expect(s.saved).toEqual([true]);
    });

  it.each([['bee', 'yes'], ['no, B', 'yes'], ['no', 'bee'], ['B', 'yes'], ['why', 'yes']])('saves no mistake while the right letter is asked about: %s, then %s', async (said, then) => {
    const [spoken, checked] = [session('I a _ a girl.', 'm', [], 'I am a girl.'), session('I a _ a girl.', 'm', [], 'I am a girl.')];
    expect(spoken.say('em')).toContain('"M"');
    spoken.say(said);
    spoken.say(then);
    checked.say('em');
    await checked.check(said);
    checked.say(then);
    expect([...spoken.saved, ...checked.saved]).not.toContain(false);
  });

  it('asks which letter is missing for another letter, and a yes to that records nothing', async () => {
    const [spoken, checked] = [session('I a _ a girl.', 'm', [], 'I am a girl.'), session('I a _ a girl.', 'm', [], 'I am a girl.')];
    spoken.say('em');
    expect(spoken.say('bee')).toContain('Which letter is missing?');
    spoken.say('yes');
    checked.say('em');
    await checked.check('b');
    checked.say('yes');
    expect([spoken.saved, checked.saved]).toEqual([[], []]);
  });

  it.each([['I s _ _ a cat.', 'ee', 'sea'], ['I _ m a girl.', 'am', 'em'], ['It is a j u _ p.', 'jump', 'why'], ['It is a j u _ p.', 'jump', 'oh'], ['It is a c _ t.', 'cat', 'o'], ['It is a c _ t.', 'a', 'um, cut']])(
    'asks which letters are missing, as before, on %s keyed %s for %s', async (sentence, key, said) => {
      const [spoken, checked] = [session(sentence, key), session(sentence, key)];
      expect(spoken.say(said)).toMatch(/^Which letters? (?:is|are) missing/);
      spoken.say('yes');
      await checked.check(said);
      checked.say('yes');
      expect([spoken.saved, checked.saved]).toEqual([[], []]);
    });

  it.each([['em', 'next'], ['em', '下一题'], ['um, em', 'next']])('asks about the letter, as before, for %s, and %s moves on without a mistake', (said, next) => {
    const s = session('I _ m a girl.', 'a', ['am'], 'I am a girl.');
    expect(s.say(said)).toContain('the letter "M"');
    s.say(next);
    expect(s.saved).toEqual([]);
  });

  it.each(['it is', 'that is right'])('asks about the right letter again for "%s", though "is" is the word, and a yes is right', (framing) => {
    const s = session('He _ s a boy.', 'i', ['is']);
    s.say('eye');
    expect(s.say(framing)).toContain('the letter "I"');
    s.say('yes');
    expect(s.saved).toEqual([true]);
  });

  it.each([['It is a c _ t.', 'a', 'um, ee', 'It is a cat.'], ['d _ c k', 'u', 'um, el', ''], ['I see a i __.', 'is', 'es, ess', ''], ['m o _ n', 'moon', 'cee，老师', ''], ['The cat is o_ a box.', 'n', '是 ef', ''], ['He is _ s l e e p.', 'He is asleep.', 'a es el ee ee p', ''], ['Go _ w a y.', 'Go away.', 'a double u a wy', '']])(
    'asks which letters are missing on %s keyed %s for a short letter name beside other words: %s', async (sentence, key, said, clue) => {
      const [spoken, later, checked] = [1, 2, 3].map(() => session(sentence, key, [], clue)) as [ReturnType<typeof session>, ReturnType<typeof session>, ReturnType<typeof session>];
      expect(spoken.say(said)).toMatch(/^Which letters? (?:is|are) missing/);
      spoken.say('yes');
      later.say('bee');
      later.say(said);
      later.say('yes');
      await checked.check(said);
      checked.say('yes');
      expect([spoken.saved, checked.saved, later.saved.includes(false)]).toEqual([[], [], false]);
    });

  it('still marks a wrong answer where the clue left the blank graded before', () => {
    const s = session('It is a c _ t.', 'a', [], 'It is a cat.');
    s.say('dog');
    expect(s.saved).toEqual([false]);
  });
});

describe('T113: the older reading decides after none or retry', () => {
  it.each([
    ['It is a c _ t.', 'cat', ['a'], 'It is a cat.', 'bee ay tea', 'B, A, T', 'I think so', /^Which letters? (?:is|are) missing/],
    ['It is a c _ t.', 'cat', ['a'], 'It is a cat.', 'bee ay tea', 'B, A, T', 'bat', undefined],
    ['I _ m a girl.', 'am', ['a'], 'I am a girl.', 'I see', 'I, C', 'I think so', undefined],
    ['Look _ t a cat.', 'at', ['a'], '', 'b, c', 'B, C', 'I think so', undefined],
  ])('lets the older reading decide on %s keyed %s (%j, clue %s) for %s (asks %s), then %s', (sentence, key, accepted, clue, first, asked, second, then) => {
    const s = session(sentence, key, accepted, clue);
    expect(s.say(first)).toContain(asked);
    const reply = s.say(second);
    if (then) expect(reply).toMatch(then);
    expect(s.saved).toEqual([]);
  });

  it.each(['c u t', 'dee oh gee', 'dog dog', 'a big dog', 'bee ay', '填 b', 'um, ee', '是 ef'])(
    'leaves %s ungraded and unasked on It is a c _ t. keyed a (clue cat), as before', (said) => {
      const s = session('It is a c _ t.', 'a', [], 'cat');
      expect(s.say(said)).toBe('continue');
      expect(s.saved).toEqual([]);
    });
});
