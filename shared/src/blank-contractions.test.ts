import { describe, expect, it } from 'vitest';
import { letterBlank } from './blank-fills';
import { assessReadingAnswer, buildEnglishFillSpec } from './reading-check';

const classify = (sentence: string, answer: string, evidence = '') => {
  const answerSpec = buildEnglishFillSpec({ subject: 'english', kind: 'fill', sentence, options: [], answer, evidence });
  return { answerSpec, lb: Boolean(letterBlank({ sentence, options: [], answer, answerSpec })) };
};

const PAIRS: readonly (readonly [short: string, long: string])[] = [
  ["It's", 'It is'], ["That's", 'That is'], ["He's", 'He is'], ["She's", 'She is'],
  ["I'm", 'I am'], ["We're", 'We are'], ["They're", 'They are'],
  ["She's", 'She has'], ["I've", 'I have'], ["I'll", 'I will'], ["Isn't", 'Is not'], ["Aren't", 'Are not'],
];

const UNDERSCORES = ['_', '__', '___', '____'];
const ARTICLES = ['', 'a ', 'an ', 'the '];
const TAILS = ['.', ' on the desk.', ' apple.'];
const ANSWERS = ['cat', 'ant', 'boy', 'a', 'is'];

const pairDiffs = (short: string, long: string, apo: string): string[] => {
  const contracted = short.replace("'", apo);
  const templates = ARTICLES.flatMap((art) => UNDERSCORES.flatMap((u) => TAILS.map((tail) => `${art}${u}${tail}`)));
  return templates.flatMap((tpl) => ANSWERS.flatMap((ans) => {
    const [r1, r2] = [classify(`${contracted} ${tpl}`, ans).lb, classify(`${long} ${tpl}`, ans).lb];
    return r1 !== r2 ? [`${contracted} ${tpl} (${ans}): ${r1} !== ${r2}`] : [];
  }));
};

describe('T112 p10 part 4: contractions are not part of printed words', () => {
  it('keeps concrete examples aligned with their long forms', () => {
    expect(classify("It's a ____.", 'cat').lb).toBe(false);
    expect(classify("I'm a ____.", 'boy').lb).toBe(false);
    expect(classify("That's a ____ on the desk.", 'pen').lb).toBe(false);
    expect(classify("It’s a ____.", 'cat').lb).toBe(false);
    expect(classify("That's c _ t.", 'a', 'cat').lb).toBe(true);
    expect(classify("It's a_ apple", 'n').lb).toBe(classify('It is a_ apple', 'n').lb);
  });

  it('grades whole-word replies on contracted non-letter blanks normally', () => {
    const q = { sentence: "It's a ____.", options: [] as string[], answer: 'cat', answerSpec: classify("It's a ____.", 'cat').answerSpec };
    expect(assessReadingAnswer(q, 'dog')).toEqual({ kind: 'verdict', verdict: { answer: 'dog', right: false, correct: 'cat' } });
    expect(assessReadingAnswer(q, 'cat')).toEqual({ kind: 'verdict', verdict: { answer: 'cat', right: true, correct: 'cat' } });
    expect(assessReadingAnswer(q, 'a CAT')).toEqual({ kind: 'verdict', verdict: { answer: 'cat', right: true, correct: 'cat' } });
    expect(assessReadingAnswer(q, 'CAT, please')).toEqual({ kind: 'verdict', verdict: { answer: 'cat', right: true, correct: 'cat' } });
  });

  it('gives contracted and long forms the same letterBlank result across generated pairs', () => {
    const diffs = PAIRS.flatMap(([short, long]) => ["'", '’'].flatMap((apo) => pairDiffs(short, long, apo)));
    expect(diffs.slice(0, 20)).toEqual([]);
  });
});

const RIGHT_CAT = { kind: 'verdict', verdict: { answer: 'cat', right: true, correct: 'cat' } };
const WRONG_DOG = { kind: 'verdict', verdict: { answer: 'dog', right: false, correct: 'cat' } };
const CONTRACTION_SENTENCES = ["It's a ____.", "That's a ____.", "I'm a ____."] as const;

// Expected right-at-once replies read from main (assessReadingAnswer on main-src).
const RIGHT_REPLIES_FROM_MAIN: readonly (readonly [reply: string, expected: typeof RIGHT_CAT])[] = [
  ['cat', RIGHT_CAT],
  ['um, cat', RIGHT_CAT],
  ['uh, cat', RIGHT_CAT],
  ['嗯, cat', RIGHT_CAT],
  ['yes, cat', RIGHT_CAT],
  ['yeah, cat', RIGHT_CAT],
  ['ok, cat', RIGHT_CAT],
  ['对, cat', RIGHT_CAT],
  ['cat, please', RIGHT_CAT],
  ['cat 老师', RIGHT_CAT],
  ['cat老师', RIGHT_CAT],
  ['a cat', RIGHT_CAT],
  ["it's a cat", RIGHT_CAT],
  ['cat, um', RIGHT_CAT],
  ['cat, yes', RIGHT_CAT],
];

// Wrong-word rows read from main (main asks about `um, dog` / `yes, dog` in full, marks `嗯, dog` wrong at once, and gives no verdict for `对, dog`).
const WRONG_REPLIES_MAIN_VERDICT: readonly (readonly [reply: string, expected: typeof WRONG_DOG])[] = [
  ['dog', WRONG_DOG],
  ['dog, please', WRONG_DOG],
  ['a dog', WRONG_DOG],
  ["it's a dog", WRONG_DOG],
];
const WRONG_REPLIES_CONFIRM: readonly (readonly [reply: string, candidate: string])[] = [
  ['um, dog', 'dog'],
  ['uh, dog', 'dog'],
  ['嗯, dog', 'dog'],
  ['yes, dog', 'dog'],
  ['yeah, dog', 'dog'],
  ['ok, dog', 'dog'],
  ['对, dog', 'dog'],
  ['dog 老师', 'dog'],
  ['dog老师', 'dog'],
  ['dog, um', 'dog'],
  ['dog, yes', 'dog'],
  ['b', 'b'],
];

describe('T112 p12 part 2: contraction whole-word blanks match main for right-at-once replies', () => {
  it('marks every reply that main marks right at once right at once across the three sentences', () => {
    const diffs = CONTRACTION_SENTENCES.flatMap((sentence) => {
      const q = { sentence, options: [] as string[], answer: 'cat', answerSpec: classify(sentence, 'cat').answerSpec };
      return RIGHT_REPLIES_FROM_MAIN.flatMap(([reply, expected]) => {
        const got = assessReadingAnswer(q, reply);
        return JSON.stringify(got) === JSON.stringify(expected) ? [] : [`${sentence} | ${reply}: ${JSON.stringify(got)}`];
      });
    });
    expect(diffs).toEqual([]);
  });

  it('keeps wrong-word verdicts aligned with main and never marks hedged/yes wrong words right', { meta: { guards: ['R272.1'] } }, () => {
    const diffs = CONTRACTION_SENTENCES.flatMap((sentence) => {
      const q = { sentence, options: [] as string[], answer: 'cat', answerSpec: classify(sentence, 'cat').answerSpec };
      const exactDiffs = WRONG_REPLIES_MAIN_VERDICT.flatMap(([reply, expected]) => {
        const got = assessReadingAnswer(q, reply);
        return JSON.stringify(got) === JSON.stringify(expected) ? [] : [`${sentence} | ${reply}: ${JSON.stringify(got)}`];
      });
      const confirmDiffs = WRONG_REPLIES_CONFIRM.flatMap(([reply, candidate]) => {
        const got = assessReadingAnswer(q, reply);
        const expected = { kind: 'confirm', reason: 'uncertain', candidate };
        return JSON.stringify(got) === JSON.stringify(expected) ? [] : [`${sentence} | ${reply}: ${JSON.stringify(got)}`];
      });
      return [...exactDiffs, ...confirmDiffs];
    });
    expect(diffs).toEqual([]);
  });

  it('never marks "um, dog" or "yes, dog" right and never returns a direct verdict on them', () => {
    for (const sentence of CONTRACTION_SENTENCES) {
      const q = { sentence, options: [] as string[], answer: 'cat', answerSpec: classify(sentence, 'cat').answerSpec };
      for (const reply of ['um, dog', 'yes, dog']) {
        expect(assessReadingAnswer(q, reply).kind).not.toBe('verdict');
      }
    }
  });

  it('leaves non-contraction unresolved blanks and letter blanks unchanged', () => {
    for (const sentence of ['This is a ____.', 'It is a ____.']) {
      const q = { sentence, options: [] as string[], answer: 'cat', answerSpec: classify(sentence, 'cat').answerSpec };
      expect(q.answerSpec.kind).toBe('unresolved');
      expect(assessReadingAnswer(q, 'um, cat')).toEqual({ kind: 'none' });
      expect(assessReadingAnswer(q, 'yes, cat')).toEqual({ kind: 'none' });
    }
    const wordSent = 'Read: I see a cat. I see a ____.';
    const wordQ = { sentence: wordSent, options: [] as string[], answer: 'cat', answerSpec: classify(wordSent, 'cat').answerSpec };
    expect(wordQ.answerSpec.kind === 'english-fill' ? wordQ.answerSpec.mode : '').toBe('word');
    expect(assessReadingAnswer(wordQ, 'um, cat')).toEqual({ kind: 'verdict', verdict: { answer: 'um, cat', right: false, correct: 'cat' } });
    expect(assessReadingAnswer(wordQ, 'yes, cat')).toEqual({ kind: 'verdict', verdict: { answer: 'yes, cat', right: false, correct: 'cat' } });
    const letterQ = { sentence: 'It is a c _ t.', options: [] as string[], answer: 'a', answerSpec: classify('It is a c _ t.', 'a', 'cat').answerSpec };
    expect(assessReadingAnswer(letterQ, 'yes, b')).toEqual({ kind: 'none' });
    expect(assessReadingAnswer(letterQ, 'um, yes')).toEqual({ kind: 'none' });
  });
});
