import { describe, expect, it } from 'vitest';
import { transcript } from './letter-transcript';

const ASK_ONE = (ch: string) => `The blank is the letter "${ch}". Right?`;
const ASK_MANY = (chs: string) => `The blanks are the letters "${chs}". Right?`;
const NO_ONE = 'Okay. Which letter goes in the blank?';
const NO_MANY = 'Okay. What is the first missing letter?';
const WHICH_ONE = 'Which letter is missing? Just tell me the letter.';
const WHICH_MANY = 'Which letters are missing? Just tell me the letters.';
const UNCLEAR_ONE = 'Tell me like this: the blank is Z. Which letter goes in the blank?';

const CAT = { sentence: 'It is a c _ t.', answer: 'a', accepted: ['cat'], hasNext: true };
const HOUSE = { sentence: 'h _ _ s e', answer: 'ou', accepted: ['house'], hasNext: true };

describe('B4/B7: spec section 2 first-turn reactions (spoken and check_answer)', () => {
  it.each(['a', 'cat', 'c a t', '填 a'])('praises right answer "%s" at once', async (reply) => {
    const [sp, tl] = [transcript(CAT), transcript(CAT)];
    expect(sp.say(reply).text).toMatch(/great job|is right/i);
    expect(sp.saved()).toEqual([expect.objectContaining({ right: true })]);
    await tl.check(reply);
    expect(tl.saved()).toEqual([expect.objectContaining({ right: true })]);
  });

  it('asks the exact question for wrong letter, letter name (right or wrong), fitting word and several letters', { meta: { guards: ['R271.3'] } }, async () => {
    const cases: readonly (readonly [{ sentence: string; answer: string; accepted?: readonly string[] }, string, string])[] = [
      [CAT, 'o', ASK_ONE('O')],
      [CAT, 'oh', ASK_ONE('O')],
      [CAT, 'cot', ASK_ONE('O')],
      [{ sentence: 'm i _ k', answer: 'l', accepted: ['milk'] }, 'el', ASK_ONE('L')],
      [{ sentence: 'c _ p', answer: 'u', accepted: ['cup'] }, 'you', ASK_ONE('U')],
      [HOUSE, 'a i', ASK_MANY('A, I')],
    ];
    for (const [blank, reply, expected] of cases) {
      const [sp, tl] = [transcript(blank), transcript(blank)];
      expect(sp.say(reply).text, `spoken ${reply}`).toBe(expected);
      expect((await tl.check(reply)).text, `tool ${reply}`).toContain(expected);
      expect([...sp.saved(), ...tl.saved()]).toEqual([]);
    }
  });

  it('asks which letter(s) are missing for unclear replies and saves nothing', async () => {
    for (const reply of ['good', 'dog', 'this is a wrong sentence']) {
      const [sp, tl] = [transcript(CAT), transcript(CAT)];
      expect(sp.say(reply).text).toBe(UNCLEAR_ONE);
      expect((await tl.check(reply)).text).toContain(UNCLEAR_ONE);
      expect([...sp.saved(), ...tl.saved()]).toEqual([]);
    }
  });

  it('moves on on next, closes on help and rereads on say it again without saving', () => {
    const nav = transcript(CAT);
    expect(nav.say('next').kind).toBe('advance');
    const reread = transcript(CAT);
    expect(reread.say('say it again').text).toMatch(/Question 1/);
    const help = transcript(CAT);
    help.say('help');
    expect([...nav.saved(), ...reread.saved(), ...help.saved()]).toEqual([]);
  });
});

describe('B4: homophones ask which letter(s) and never save a mistake', () => {
  it.each([
    [{ sentence: 'We s__ a cat.', answer: 'ee', accepted: ['see'] }, 'sea', WHICH_MANY],
    [{ sentence: 'I s _ e a cat.', answer: 'e', accepted: ['see'] }, 'sea', WHICH_ONE],
    [{ sentence: 'It is a p _ a.', answer: 'e', accepted: ['pea'] }, 'pee', WHICH_ONE],
    [{ sentence: 'It is a p _ _.', answer: 'ea', accepted: ['pea'] }, 'pee', WHICH_MANY],
    [{ sentence: 'It is a t _ a.', answer: 'e', accepted: ['tea'] }, 'tee', WHICH_ONE],
    [{ sentence: 'I see a s _ n.', answer: 'u', accepted: ['sun'] }, 'son', WHICH_ONE],
    [{ sentence: 'I see a s u _.', answer: 'n', accepted: ['sun'] }, 'son', WHICH_ONE],
  ])('gives which-letter line on %o for "%s" even after yes', async (blank, reply, expected) => {
    const [sp, tl] = [transcript(blank), transcript(blank)];
    expect(sp.say(reply).text).toBe(expected);
    sp.say('yes');
    expect((await tl.check(reply)).text).toContain(expected);
    tl.say('yes');
    expect([...sp.saved(), ...tl.saved()]).toEqual([]);
  });
});

describe('B4/B7: after the question (spoken and check_answer)', () => {
  it.each(['yes', 'Oh, yes!', '对'])('saves the asked wrong letter on spoken "%s" and never on check_answer', { meta: { guards: ['R271.4'], cases: [
    'B4/B7: after the question (spoken and check_answer) saves the asked wrong letter on spoken "yes" and never on check_answer',
    'B4/B7: after the question (spoken and check_answer) saves the asked wrong letter on spoken "Oh, yes!" and never on check_answer',
    'B4/B7: after the question (spoken and check_answer) saves the asked wrong letter on spoken "对" and never on check_answer',
  ] } }, async (yes) => {
    const [sp, tl] = [transcript(CAT), transcript(CAT)];
    sp.say('o');
    sp.say(yes);
    expect(sp.saved()).toEqual([{ n: 1, answer: 'o', right: false }]);
    tl.say('o');
    await tl.check(yes);
    expect(tl.saved()).toEqual([]);
  });

  it('handles clear yes on right letter and "no" refusal', () => {
    const milk = { sentence: 'm i _ k', answer: 'l', accepted: ['milk'] };
    const y = transcript(milk);
    y.say('el');
    expect(y.say('yes').text).toMatch(/great job|is right/i);
    expect(y.saved()).toEqual([expect.objectContaining({ right: true })]);
    const n1 = transcript(CAT);
    n1.say('o');
    expect(n1.say('no').text).toBe(NO_ONE);
    n1.say('yes');
    const n2 = transcript(HOUSE);
    n2.say('a i');
    expect(n2.say('no').text).toBe(NO_MANY);
    expect([...n1.saved(), ...n2.saved()]).toEqual([]);
  });

  it('handles right answer and another letter while a question is open', () => {
    const fix = transcript(CAT);
    fix.say('o');
    expect(fix.say('a').text).toMatch(/great job|is right/i);
    expect(fix.saved()).toEqual([expect.objectContaining({ right: true })]);
    const other = transcript(CAT);
    other.say('o');
    expect(other.say('b').text).toBe(ASK_ONE('B'));
    expect(other.saved()).toEqual([]);
  });

  it('re-asks once then gives which-letter on repeated wrong letter; marks repeated right letter right', () => {
    const wrong = transcript(CAT);
    expect(wrong.say('o').text).toBe(ASK_ONE('O'));
    expect(wrong.say('o').text).toBe(ASK_ONE('O'));
    expect(wrong.say('o').text).toBe(WHICH_ONE);
    wrong.say('yes');
    expect(wrong.saved()).toEqual([]);
    const right = transcript({ sentence: 'm i _ k', answer: 'l', accepted: ['milk'] });
    expect(right.say('el').text).toBe(ASK_ONE('L'));
    expect(right.say('el').text).toMatch(/great job|is right/i);
    expect(right.saved()).toEqual([expect.objectContaining({ right: true })]);
  });

  it.each(['um, yes', 'yes?'])('re-asks the same question on "%s" without saving', async (reply) => {
    const [sp, tl] = [transcript(CAT), transcript(CAT)];
    sp.say('o');
    expect(sp.say(reply).text).toBe(ASK_ONE('O'));
    tl.say('o');
    expect((await tl.check(reply)).text).toContain(ASK_ONE('O'));
    expect([...sp.saved(), ...tl.saved()]).toEqual([]);
  });

  it('closes the question on unclear reply so a later yes saves nothing', async () => {
    const [sp, tl] = [transcript(CAT), transcript(CAT)];
    sp.say('o');
    expect(sp.say('good').text).toBe(UNCLEAR_ONE);
    sp.say('yes');
    tl.say('o');
    expect((await tl.check('good')).text).toContain(UNCLEAR_ONE);
    tl.say('yes');
    expect([...sp.saved(), ...tl.saved()]).toEqual([]);
  });
});
