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
])('F03 leaves the spoken letter name %s ungraded in typed assessReadingAnswer', { meta: { guards: ['R233.1'], cases: [
  'F03 leaves the spoken letter name pea ungraded in typed assessReadingAnswer',
  'F03 leaves the spoken letter name pee ungraded in typed assessReadingAnswer',
  'F03 leaves the spoken letter name bee ungraded in typed assessReadingAnswer',
  'F03 leaves the spoken letter name bea ungraded in typed assessReadingAnswer',
  'F03 leaves the spoken letter name see ungraded in typed assessReadingAnswer',
  'F03 leaves the spoken letter name sea ungraded in typed assessReadingAnswer',
  'F03 leaves the spoken letter name tea ungraded in typed assessReadingAnswer',
  'F03 leaves the spoken letter name tee ungraded in typed assessReadingAnswer',
  'F03 leaves the spoken letter name jay ungraded in typed assessReadingAnswer',
  'F03 leaves the spoken letter name kay ungraded in typed assessReadingAnswer',
  'F03 leaves the spoken letter name queue ungraded in typed assessReadingAnswer',
  'F03 leaves the spoken letter name cue ungraded in typed assessReadingAnswer',
  'F03 leaves the spoken letter name why ungraded in typed assessReadingAnswer',
  'F03 leaves the spoken letter name eye ungraded in typed assessReadingAnswer',
  'F03 leaves the spoken letter name oh ungraded in typed assessReadingAnswer',
  'F03 leaves the spoken letter name you ungraded in typed assessReadingAnswer',
  'F03 leaves the spoken letter name are ungraded in typed assessReadingAnswer',
] } }, (heard) => {
  expect(assessReadingAnswer(soup, heard)).toEqual({ kind: 'none' });
});

it.each(['You.', 'you。', 'I think you', 'the letter you'])('F03 leaves %s ungraded in typed assessReadingAnswer', { meta: { guards: ['R233.2'], cases: [
  'F03 leaves You. ungraded in typed assessReadingAnswer', 'F03 leaves you。 ungraded in typed assessReadingAnswer',
  'F03 leaves I think you ungraded in typed assessReadingAnswer', 'F03 leaves the letter you ungraded in typed assessReadingAnswer',
] } }, (heard) => {
  expect(assessReadingAnswer(soup, heard)).toEqual({ kind: 'none' });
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
  expect(assessReadingAnswer(soup, 'you or a')).toEqual({ kind: 'none' });
});

it.each(['sea', 'pea', 'Sea.'])('F03 keeps the word %s when it fits the printed pattern', { meta: { guards: ['R233.4'], cases: [
  'F03 keeps the word sea when it fits the printed pattern', 'F03 keeps the word pea when it fits the printed pattern',
  'F03 keeps the word Sea. when it fits the printed pattern',
] } }, (heard) => {
  const tea = fill('Write the missing letter. _ e a', 't', ['tea']);
  expect(assessReadingAnswer(tea, heard)).toMatchObject({ kind: 'verdict', verdict: { answer: heard[0]!.toLowerCase(), right: false } });
  expect(assessReadingAnswer(tea, 'tea')).toMatchObject({ kind: 'verdict', verdict: { right: true } });
});

it.each([
  ['dee', 'd'], ['gee', 'g'], ['ell', 'l'], ['em', 'm'], ['en', 'n'], ['ar', 'r'], ['ess', 's'], ['ex', 'x'], ['eff', 'f'],
  ['vee', 'v'], ['zee', 'z'], ['zed', 'z'], ['aitch', 'h'], ['double u', 'w'], ['Double you.', 'w'],
])('F03 leaves the written letter name %s ungraded in typed assessReadingAnswer', { meta: { guards: ['R233.22'], cases: [
  'F03 leaves the written letter name dee ungraded in typed assessReadingAnswer', 'F03 leaves the written letter name gee ungraded in typed assessReadingAnswer',
  'F03 leaves the written letter name ell ungraded in typed assessReadingAnswer', 'F03 leaves the written letter name em ungraded in typed assessReadingAnswer',
  'F03 leaves the written letter name en ungraded in typed assessReadingAnswer', 'F03 leaves the written letter name ar ungraded in typed assessReadingAnswer',
  'F03 leaves the written letter name ess ungraded in typed assessReadingAnswer', 'F03 leaves the written letter name ex ungraded in typed assessReadingAnswer',
  'F03 leaves the written letter name eff ungraded in typed assessReadingAnswer', 'F03 leaves the written letter name vee ungraded in typed assessReadingAnswer',
  'F03 leaves the written letter name zee ungraded in typed assessReadingAnswer', 'F03 leaves the written letter name zed ungraded in typed assessReadingAnswer',
  'F03 leaves the written letter name aitch ungraded in typed assessReadingAnswer', 'F03 leaves the written letter name double u ungraded in typed assessReadingAnswer',
  'F03 leaves the written letter name Double you. ungraded in typed assessReadingAnswer',
] } }, (heard) => {
  expect(assessReadingAnswer(soup, heard)).toEqual({ kind: 'none' });
});

it.each(['sea', 'um, sea', 'sea sea', 'I said sea'])('F03 grades plain fitting word sea wrong and leaves framed %s ungraded when typed', { meta: { guards: ['R233.23'], cases: [
  'F03 grades plain fitting word sea wrong and leaves framed sea ungraded when typed',
  'F03 grades plain fitting word sea wrong and leaves framed um, sea ungraded when typed',
  'F03 grades plain fitting word sea wrong and leaves framed sea sea ungraded when typed',
  'F03 grades plain fitting word sea wrong and leaves framed I said sea ungraded when typed',
] } }, (heard) => {
  const tea = fill('Write the missing letter. _ e a', 't', ['tea']);
  expect(assessReadingAnswer(tea, heard)).toEqual(heard === 'sea' ? { kind: 'verdict', verdict: { answer: 's', right: false, correct: 't' } } : { kind: 'none' });
});

it.each(['it\'s why', 'the letter why', 'why why', 'I think it\'s why', '好的，it\'s why'])('F03 leaves "%s" ungraded in typed assessReadingAnswer', { meta: { guards: ['R233.178'], cases: [
  'F03 leaves "it\'s why" ungraded in typed assessReadingAnswer', 'F03 leaves "the letter why" ungraded in typed assessReadingAnswer',
  'F03 leaves "why why" ungraded in typed assessReadingAnswer',
  'F03 leaves "I think it\'s why" ungraded in typed assessReadingAnswer',
  'F03 leaves "好的，it\'s why" ungraded in typed assessReadingAnswer',
] } }, (heard) => {
  expect(assessReadingAnswer(soup, heard)).toEqual({ kind: 'none' });
});

it.each(['why is it y?', 'why is that right?', 'tell me why', 'why not', 'but why', 'why u', 'I don\'t know why'])('F03 leaves "%s" a question', { meta: { guards: ['R233.179'], cases: [
  'F03 leaves "why is it y?" a question', 'F03 leaves "why is that right?" a question',
  'F03 leaves "tell me why" a question', 'F03 leaves "why not" a question', 'F03 leaves "but why" a question',
  'F03 leaves "why u" a question', 'F03 leaves "I don\'t know why" a question',
] } }, (heard) => {
  expect(assessReadingAnswer(soup, heard)).toEqual({ kind: 'none' });
});
