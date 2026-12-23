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
])('F03 asks about the letter when a missing-letters blank hears its name %s', { meta: { guards: ['R233.1'], cases: [
  'F03 asks about the letter when a missing-letters blank hears its name pea',
  'F03 asks about the letter when a missing-letters blank hears its name pee',
  'F03 asks about the letter when a missing-letters blank hears its name bee',
  'F03 asks about the letter when a missing-letters blank hears its name bea',
  'F03 asks about the letter when a missing-letters blank hears its name see',
  'F03 asks about the letter when a missing-letters blank hears its name sea',
  'F03 asks about the letter when a missing-letters blank hears its name tea',
  'F03 asks about the letter when a missing-letters blank hears its name tee',
  'F03 asks about the letter when a missing-letters blank hears its name jay',
  'F03 asks about the letter when a missing-letters blank hears its name kay',
  'F03 asks about the letter when a missing-letters blank hears its name queue',
  'F03 asks about the letter when a missing-letters blank hears its name cue',
  'F03 asks about the letter when a missing-letters blank hears its name why',
  'F03 asks about the letter when a missing-letters blank hears its name eye',
  'F03 asks about the letter when a missing-letters blank hears its name oh',
  'F03 asks about the letter when a missing-letters blank hears its name you',
  'F03 asks about the letter when a missing-letters blank hears its name are',
] } }, (heard, letter) => {
  expect(assessReadingAnswer(soup, heard)).toMatchObject({ kind: 'confirm', candidate: letter });
});

it.each(['You.', 'you。', 'I think you', 'the letter you'])('F03 reads the letter name inside %s', { meta: { guards: ['R233.2'], cases: [
  'F03 reads the letter name inside You.', 'F03 reads the letter name inside you。',
  'F03 reads the letter name inside I think you', 'F03 reads the letter name inside the letter you',
] } }, (heard) => {
  expect(assessReadingAnswer(soup, heard)).toMatchObject({ kind: 'confirm', candidate: 'u' });
});

it('F03 never turns "you" into a letter outside missing-letters blanks', { meta: { guards: ['R233.3'] } }, () => {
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

it.each(['sea', 'pea', 'Sea.'])('F03 keeps the word %s when it fits the printed pattern', { meta: { guards: ['R233.4'], cases: [
  'F03 keeps the word sea when it fits the printed pattern', 'F03 keeps the word pea when it fits the printed pattern',
  'F03 keeps the word Sea. when it fits the printed pattern',
] } }, (heard) => {
  const tea = fill('Write the missing letter. _ e a', 't', ['tea']);
  expect(assessReadingAnswer(tea, heard)).toMatchObject({ kind: 'confirm', candidate: heard });
  expect(assessReadingAnswer(tea, 'tea')).toMatchObject({ kind: 'verdict', verdict: { right: true } });
});

it.each([
  ['dee', 'd'], ['gee', 'g'], ['ell', 'l'], ['em', 'm'], ['en', 'n'], ['ar', 'r'], ['ess', 's'], ['ex', 'x'], ['eff', 'f'],
  ['vee', 'v'], ['zee', 'z'], ['zed', 'z'], ['aitch', 'h'], ['double u', 'w'], ['Double you.', 'w'],
])('F03 knows the written letter name %s', { meta: { guards: ['R233.22'], cases: [
  'F03 knows the written letter name dee', 'F03 knows the written letter name gee',
  'F03 knows the written letter name ell', 'F03 knows the written letter name em',
  'F03 knows the written letter name en', 'F03 knows the written letter name ar',
  'F03 knows the written letter name ess', 'F03 knows the written letter name ex',
  'F03 knows the written letter name eff', 'F03 knows the written letter name vee',
  'F03 knows the written letter name zee', 'F03 knows the written letter name zed',
  'F03 knows the written letter name aitch', 'F03 knows the written letter name double u',
  'F03 knows the written letter name Double you.',
] } }, (heard, letter) => {
  expect(assessReadingAnswer(soup, heard)).toMatchObject({ kind: 'confirm', candidate: letter, letter: true });
});

it.each(['sea', 'um, sea', 'sea sea', 'I said sea'])('F03 asks about the word, not the letter, for %s when it fits', { meta: { guards: ['R233.23'], cases: [
  'F03 asks about the word, not the letter, for sea when it fits',
  'F03 asks about the word, not the letter, for um, sea when it fits',
  'F03 asks about the word, not the letter, for sea sea when it fits',
  'F03 asks about the word, not the letter, for I said sea when it fits',
] } }, (heard) => {
  const tea = fill('Write the missing letter. _ e a', 't', ['tea']);
  expect(assessReadingAnswer(tea, heard)).toMatchObject({ kind: 'confirm', candidate: 'sea' });
});

it.each(['it\'s why', 'the letter why', 'why why', 'I think it\'s why', '好的，it\'s why'])('F03 takes "%s" as the letter Y, not a question', { meta: { guards: ['R233.178'], cases: [
  'F03 takes "it\'s why" as the letter Y, not a question', 'F03 takes "the letter why" as the letter Y, not a question',
  'F03 takes "why why" as the letter Y, not a question',
  'F03 takes "I think it\'s why" as the letter Y, not a question',
  'F03 takes "好的，it\'s why" as the letter Y, not a question',
] } }, (heard) => {
  expect(assessReadingAnswer(soup, heard)).toMatchObject({ kind: 'confirm', candidate: 'y', letter: true });
});

it.each(['why is it y?', 'why is that right?', 'tell me why', 'why not', 'but why', 'why u', 'I don\'t know why'])('F03 leaves "%s" a question', { meta: { guards: ['R233.179'], cases: [
  'F03 leaves "why is it y?" a question', 'F03 leaves "why is that right?" a question',
  'F03 leaves "tell me why" a question', 'F03 leaves "why not" a question', 'F03 leaves "but why" a question',
  'F03 leaves "why u" a question', 'F03 leaves "I don\'t know why" a question',
] } }, (heard) => {
  expect(assessReadingAnswer(soup, heard)).toEqual({ kind: 'none' });
});
