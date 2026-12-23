import { expect, it } from 'vitest';
import { assessReadingAnswer, buildEnglishFillSpec } from './index';

// F03: speech recognition writes a spoken letter as a word ("u" is heard as "you").
const fill = (sentence: string, answer: string, accepted: string[] = []) => ({
  sentence, options: [], answer,
  answerSpec: buildEnglishFillSpec({ subject: 'english', kind: 'fill', sentence, options: [], answer, accepted }),
});
const soup = fill('Write the missing letter. s o _ p', 'u', ['soup']);

it.each([
  ['pea', 'p'], ['pee', 'p'], ['bee', 'b'], ['bea', 'b'], ['see', 'c'], ['sea', 'c'], ['tea', 't'], ['tee', 't'],
  ['jay', 'j'], ['kay', 'k'], ['queue', 'q'], ['cue', 'q'], ['why', 'y'], ['eye', 'i'], ['oh', 'o'], ['you', 'u'], ['are', 'r'],
])('F03 asks about the letter when a missing-letters blank hears its name %s', (heard, letter) => {
  expect(assessReadingAnswer(soup, heard)).toMatchObject({ kind: 'confirm', candidate: letter });
});

it.each(['You.', 'you。', 'I think you', 'the letter you'])('F03 reads the letter name inside %s', (heard) => {
  expect(assessReadingAnswer(soup, heard)).toMatchObject({ kind: 'confirm', candidate: 'u' });
});

it('F03 never turns "you" into a letter outside missing-letters blanks', () => {
  const you = fill('Thank you. I thank ____.', 'you');
  expect(you.answerSpec.kind).toBe('english-fill');
  expect(assessReadingAnswer(you, 'you')).toMatchObject({ kind: 'verdict', verdict: { answer: 'you', right: true } });
  expect(JSON.stringify(assessReadingAnswer(you, 'bee'))).not.toContain('"candidate":"b"');
});

it.each(['u', 'letter U', 'soup', 's o u p', 's-o-u-p'])('F03 still passes %s directly', (said) => {
  expect(assessReadingAnswer(soup, said)).toMatchObject({ kind: 'verdict', verdict: { right: true } });
});

it('F03 keeps wrong plain letters and competing guesses, and asks for the letter after a negation', () => {
  expect(assessReadingAnswer(soup, 'a')).toMatchObject({ kind: 'verdict', verdict: { answer: 'a', right: false } });
  expect(assessReadingAnswer(soup, 'not you')).toMatchObject({ kind: 'retry' });
  expect(assessReadingAnswer(soup, 'you or a')).toMatchObject({ kind: 'confirm', candidate: 'you or a', reason: 'ambiguous' });
});

it.each(['sea', 'pea', 'Sea.'])('F03 keeps the word %s when it fits the printed pattern', (heard) => {
  const tea = fill('Write the missing letter. _ e a', 't', ['tea']);
  expect(assessReadingAnswer(tea, heard)).toMatchObject({ kind: 'confirm', candidate: heard });
  expect(assessReadingAnswer(tea, 'tea')).toMatchObject({ kind: 'verdict', verdict: { right: true } });
});

it.each([
  ['dee', 'd'], ['gee', 'g'], ['ell', 'l'], ['em', 'm'], ['en', 'n'], ['ar', 'r'], ['ess', 's'], ['ex', 'x'], ['eff', 'f'],
  ['vee', 'v'], ['zee', 'z'], ['zed', 'z'], ['aitch', 'h'], ['double u', 'w'], ['Double you.', 'w'],
])('F03 knows the written letter name %s', (heard, letter) => {
  expect(assessReadingAnswer(soup, heard)).toMatchObject({ kind: 'confirm', candidate: letter, letter: true });
});

it.each(['sea', 'um, sea', 'sea sea', 'I said sea'])('F03 asks about the word, not the letter, for %s when it fits', (heard) => {
  const tea = fill('Write the missing letter. _ e a', 't', ['tea']);
  expect(assessReadingAnswer(tea, heard)).toMatchObject({ kind: 'confirm', candidate: 'sea' });
});

it.each(['it\'s why', 'the letter why', 'why why', 'I think it\'s why', '好的，it\'s why'])('F03 takes "%s" as the letter Y, not a question', (heard) => {
  expect(assessReadingAnswer(soup, heard)).toMatchObject({ kind: 'confirm', candidate: 'y', letter: true });
});

it.each(['why is it y?', 'why is that right?', 'tell me why', 'why not', 'but why', 'why u', 'I don\'t know why'])('F03 leaves "%s" a question', (heard) => {
  expect(assessReadingAnswer(soup, heard)).toEqual({ kind: 'none' });
});
