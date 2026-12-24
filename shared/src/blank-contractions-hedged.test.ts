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

// 51 of 80 combinations (leads: 'um, ', 'yes, ', '对, ', ''; tails: '', ' 老师';
// phrases: 'is that right?', 'is this right?', 'can you help me', 'let me think',
// 'say it again', 'I know', 'read it', 'why', 'the answer is', 'good') returned none on base.
const BASE_NONE_EVERYDAY: readonly string[] = [
  'um, is that right?', 'um, is that right? 老师', 'um, is this right? 老师', 'um, can you help me 老师',
  'um, let me think 老师', 'um, say it again 老师', 'um, I know 老师', 'um, read it 老师',
  'um, why', 'um, why 老师', 'um, the answer is 老师', 'um, good 老师',
  'yes, is that right?', 'yes, is that right? 老师', 'yes, is this right? 老师', 'yes, can you help me 老师',
  'yes, let me think 老师', 'yes, say it again 老师', 'yes, I know 老师', 'yes, read it 老师',
  'yes, why', 'yes, why 老师', 'yes, the answer is 老师', 'yes, good 老师',
  '对, is that right? 老师', '对, is this right? 老师', '对, can you help me', '对, can you help me 老师',
  '对, let me think', '对, let me think 老师', '对, say it again', '对, say it again 老师',
  '对, I know', '对, I know 老师', '对, read it', '对, read it 老师',
  '对, why', '对, why 老师', '对, the answer is', '对, the answer is 老师',
  '对, good', '对, good 老师',
  'is that right? 老师', 'is this right? 老师', 'can you help me 老师', 'let me think 老师',
  'say it again 老师', 'I know 老师', 'read it 老师', 'why 老师', 'good 老师',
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

  it('keeps everyday phrases that return none on base as none across the three contraction sentences', { meta: { guards: ['R274.3'] } }, () => {
    const diffs = SENTENCES.flatMap((sentence) => {
      const q = questionFor(sentence);
      return BASE_NONE_EVERYDAY.flatMap((reply) => {
        const got = assessReadingAnswer(q, reply);
        return got.kind === 'none' ? [] : [`${sentence} | ${reply}: ${JSON.stringify(got)}`];
      });
    });
    expect(diffs).toEqual([]);
  });
});
