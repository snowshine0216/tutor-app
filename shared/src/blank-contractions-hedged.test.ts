import { describe, expect, it } from 'vitest';
import { mainWrongConfirm } from './blank-main';
import { assessReadingAnswer, buildEnglishFillSpec } from './reading-check';

const SENTENCES = ["It's a ____.", "That's a ____.", "I'm a ____."] as const;

const questionFor = (sentence: string) => {
  const answerSpec = buildEnglishFillSpec({ subject: 'english', kind: 'fill', sentence, options: [], answer: 'cat', evidence: '' });
  return { sentence, options: [] as string[], answer: 'cat', answerSpec };
};

// Expected values taken from running assessReadingAnswer on main before this change (c5f4e75).
const BASE_EXPECTED: readonly (readonly [reply: string, expected: unknown])[] = [
  ['ice cream!', { kind: 'verdict', verdict: { answer: 'ice cream', right: false, correct: 'cat' } }],
  ['ice cream.', { kind: 'confirm', reason: 'uncertain', candidate: 'ice cream.' }],
  ['ice-cream', { kind: 'confirm', reason: 'uncertain', candidate: 'ice-cream' }],
  ['dog, no', { kind: 'confirm', reason: 'uncertain', candidate: 'dog, no' }],
  ['dog, cat', { kind: 'confirm', reason: 'uncertain', candidate: 'dog, cat' }],
  ['I said dog', { kind: 'confirm', reason: 'uncertain', candidate: 'I said dog' }],
  ['I think yes', { kind: 'none' }],
  ['yes, I think', { kind: 'confirm', reason: 'uncertain', candidate: 'yes, I think' }],
  ['um, I mean', { kind: 'none' }],
  ['yes, I mean', { kind: 'none' }],
  ['I mean, yes', { kind: 'none' }],
  ['um, right', { kind: 'none' }],
];

const CASES = SENTENCES.flatMap((sentence) => BASE_EXPECTED.map(([reply, expected]) => [sentence, reply, expected] as const));

describe('contraction hedged-only confirm', () => {
  it.each(CASES)('matches base for %s | %s', { meta: { guards: ['R273.4'], cases: [
    "contraction hedged-only confirm matches base for It's a ____. | ice cream!", "contraction hedged-only confirm matches base for It's a ____. | ice cream.", "contraction hedged-only confirm matches base for It's a ____. | ice-cream", "contraction hedged-only confirm matches base for It's a ____. | dog, no",
    "contraction hedged-only confirm matches base for It's a ____. | dog, cat", "contraction hedged-only confirm matches base for It's a ____. | I said dog", "contraction hedged-only confirm matches base for It's a ____. | I think yes", "contraction hedged-only confirm matches base for It's a ____. | yes, I think",
    "contraction hedged-only confirm matches base for It's a ____. | um, I mean", "contraction hedged-only confirm matches base for It's a ____. | yes, I mean", "contraction hedged-only confirm matches base for It's a ____. | I mean, yes", "contraction hedged-only confirm matches base for It's a ____. | um, right",
    "contraction hedged-only confirm matches base for That's a ____. | ice cream!", "contraction hedged-only confirm matches base for That's a ____. | ice cream.", "contraction hedged-only confirm matches base for That's a ____. | ice-cream", "contraction hedged-only confirm matches base for That's a ____. | dog, no",
    "contraction hedged-only confirm matches base for That's a ____. | dog, cat", "contraction hedged-only confirm matches base for That's a ____. | I said dog", "contraction hedged-only confirm matches base for That's a ____. | I think yes", "contraction hedged-only confirm matches base for That's a ____. | yes, I think",
    "contraction hedged-only confirm matches base for That's a ____. | um, I mean", "contraction hedged-only confirm matches base for That's a ____. | yes, I mean", "contraction hedged-only confirm matches base for That's a ____. | I mean, yes", "contraction hedged-only confirm matches base for That's a ____. | um, right",
    "contraction hedged-only confirm matches base for I'm a ____. | ice cream!", "contraction hedged-only confirm matches base for I'm a ____. | ice cream.", "contraction hedged-only confirm matches base for I'm a ____. | ice-cream", "contraction hedged-only confirm matches base for I'm a ____. | dog, no",
    "contraction hedged-only confirm matches base for I'm a ____. | dog, cat", "contraction hedged-only confirm matches base for I'm a ____. | I said dog", "contraction hedged-only confirm matches base for I'm a ____. | I think yes", "contraction hedged-only confirm matches base for I'm a ____. | yes, I think",
    "contraction hedged-only confirm matches base for I'm a ____. | um, I mean", "contraction hedged-only confirm matches base for I'm a ____. | yes, I mean", "contraction hedged-only confirm matches base for I'm a ____. | I mean, yes", "contraction hedged-only confirm matches base for I'm a ____. | um, right",
  ] } }, (sentence, reply, expected) => {
    expect(assessReadingAnswer(questionFor(sentence), reply)).toEqual(expected);
  });

  it('keeps "yes, cat 老师" right at once across the three contraction sentences', () => {
    for (const sentence of SENTENCES) {
      expect(assessReadingAnswer(questionFor(sentence), 'yes, cat 老师')).toEqual({
        kind: 'verdict',
        verdict: { answer: 'cat', right: true, correct: 'cat' },
      });
    }
  });

  it('returns null from mainWrongConfirm when trimmed text is only framing', () => {
    const spec = questionFor("It's a ____.").answerSpec;
    if (spec.kind !== 'english-fill') throw new Error('expected english-fill');
    for (const reply of ['I think yes', 'yes, I think', 'um, I mean', 'yes, I mean', 'um, right']) {
      expect(mainWrongConfirm(spec, reply, false)).toBeNull();
    }
  });
});
