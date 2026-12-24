import { describe, expect, it } from 'vitest';
import { letterBlank } from './letter-clean';
import { assessReadingAnswer, buildEnglishFillSpec, type KeyedReading } from './reading-check';
import { spelledOut } from './letter-spelled';

const fill = (sentence: string, answer: string, evidence?: string, accepted?: readonly string[]): KeyedReading => ({
  sentence, options: [], answer,
  answerSpec: buildEnglishFillSpec({ subject: 'english', kind: 'fill', sentence, options: [], answer, evidence, accepted }),
});

const bat = fill('It is a _at.', 'b', 'bat', ['bat']);
const ay = fill('It is _y.', 'a');

const timed = <T>(run: () => T) => {
  const start = Date.now();
  const value = run();
  return { value, ms: Date.now() - start };
};

describe('T113: a long reply is read without a growing delay', () => {
  it('finishes within 2 s for 24 repeated "b" words followed by "dog"', () => {
    const { value, ms } = timed(() => assessReadingAnswer(bat, `${'b '.repeat(24)}dog`));
    expect(value).toEqual({ kind: 'retry', prompt: 'Which letter is missing? Just tell me the letter.' });
    expect(ms).toBeLessThan(2000);
  }, 30_000);

  it('finishes within 2 s for 24 repeated "ay" words followed by "dog" on a blank accepting "a" and "ay"', () => {
    expect(ay.answerSpec).toMatchObject({ kind: 'english-fill', accepted: ['a', 'ay'] });
    const { value, ms } = timed(() => spelledOut(letterBlank(ay), `${'ay '.repeat(24)}dog`));
    expect(value).toBeUndefined();
    expect(ms).toBeLessThan(2000);
  }, 30_000);

  it('keeps the named-letter cut before the raw word cut on "a"/"ay"', () => {
    expect(spelledOut(letterBlank(ay), 'ay ay')).toEqual({ kind: 'confirm', reason: 'uncertain', candidate: 'a', letter: true });
    expect(spelledOut(letterBlank(ay), 'ay a')).toEqual({ kind: 'confirm', reason: 'uncertain', candidate: 'a', letter: true });
    expect(spelledOut(letterBlank(ay), 'a ay')).toEqual({ kind: 'confirm', reason: 'uncertain', candidate: 'a', letter: true });
  });

  it('handles a long reply of 60 letters and a 100-word unmatched reply quickly', () => {
    const longB = timed(() => spelledOut(letterBlank(bat), 'b '.repeat(60).trim()));
    expect(longB.value).toEqual({ kind: 'confirm', reason: 'uncertain', candidate: 'b', letter: true });
    expect(longB.ms).toBeLessThan(2000);

    const longX = timed(() => spelledOut(letterBlank(bat), 'x '.repeat(100).trim()));
    expect(longX.value).toBeUndefined();
    expect(longX.ms).toBeLessThan(2000);
  });

  it('handles 60 letters with matching words quickly', () => {
    const { value, ms } = timed(() => spelledOut(letterBlank(bat), 'b a t '.repeat(20).trim()));
    expect(value).toEqual({ kind: 'confirm', reason: 'uncertain', candidate: 'bat', letter: true });
    expect(ms).toBeLessThan(2000);
  });
});
