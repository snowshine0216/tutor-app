import { describe, expect, it } from 'vitest';
import { askedAfter, violations } from './letter-oracle';
import type { Talk, Token } from './letter-random';

// The oracle on made-up results: each thing it must not excuse.
const um: Token = { text: 'um', kind: 'hesitation' };
const eye: Token = { text: 'I', kind: 'letter', letter: 'i' };
const en: Token = { text: '嗯', kind: 'yes' };
const talk = (...reply: Token[]): Talk => ({ blank: 3, opener: [], reply, text: '', tool: false });
const none = { atOnce: [], byYes: [], asked: '', rightAtOnce: [], mainRight: false, savedRight: false };

describe('F03 oracle', () => {
  it('counts a wrong letter graded at once beside a hesitation, even one she named', () => {
    expect(violations(talk(um, eye), '', { ...none, atOnce: ['i'] }).mistakes).toContain('i');
    expect(violations(talk(eye), '', { ...none, atOnce: ['i'] }).mistakes).toEqual([]);
  });

  it('does not take 嗯 beside another hesitation for agreement, wrong or right', () => {
    expect(violations(talk(en, um), 'b', { ...none, atOnce: ['b'] }).mistakes).toContain('b');
    expect(violations(talk(en, um), 'u', { ...none, rightAtOnce: ['u'] }).mistakes).toContain('u');
    expect(violations(talk(en), 'b', { ...none, atOnce: ['b'] }).mistakes).toEqual([]);
  });

  it('takes 啊 standing apart after 嗯 for a hesitation, and leaves it alone beside anything else', () => {
    const ah: Token = { text: '啊', kind: 'particle' };
    expect(violations(talk(en, ah), 'b', { ...none, atOnce: ['b'] }).mistakes).toContain('b');
    expect(violations(talk({ text: '对', kind: 'yes' }, ah), 'b', { ...none, atOnce: ['b'] }).mistakes).toEqual([]);
  });

  it.each(['Which letter is missing? Just tell me the letter.', 'Okay, what is your answer?', 'Question 2. Read it.'])(
    'forgets the asked letter once the app says "%s", so a later yes that saves it counts', (output) => {
      const asked = askedAfter('b', output);
      expect(asked).toBe('');
      expect(violations(talk(um), 'b', { ...none, asked, byYes: ['b'] }).mistakes).toContain('b');
    });

  it('keeps the asked letter while the same question stands', () => {
    expect(askedAfter('b', '{"kind":"continue"}')).toBe('b');
    expect(askedAfter('b', 'Do you mean the letter "I"?')).toBe('i');
  });

  it('reports a right answer lost against the reading of main', () => {
    expect(violations(talk(um), '', { ...none, mainRight: true }).lost).toBe(true);
    expect(violations(talk(um), '', { ...none, mainRight: true, savedRight: true }).lost).toBe(false);
  });
});
