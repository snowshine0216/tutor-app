import { buildEnglishFillSpec, letterBlank } from '@tutor/shared';
import { describe, expect, it } from 'vitest';
import { parseLesson } from '../../brain/reading';
import { readingKit } from './reading';

// F03: which fill-ins are letter blanks. Only what touches the blank decides, never letters elsewhere.
type Kind = 'letter' | 'sentence' | 'unresolved';
const ROWS: ReadonlyArray<readonly [sentence: string, answer: string, kind: Kind]> = [
  ['I ____ a chair.', 'have', 'sentence'], ['I ____ a train.', 'see', 'sentence'], ['I ____ a sailor.', 'am', 'sentence'],
  ['I ____ a snail.', 'see', 'sentence'], ['Hi, Maria! I ____ a girl.', 'am', 'sentence'], ['I ____ a piano.', 'have', 'sentence'],
  ['I ____ a girl again.', 'am', 'sentence'], ['I ____ a girl.', 'am', 'sentence'], ['I ____ a bird.', 'see', 'sentence'],
  ['I ____ a 7-year-old girl.', 'am', 'sentence'], ['I ____ a.', 'am', 'sentence'], ['I ____ a', 'am', 'sentence'],
  ['____ I a girl?', 'Am', 'sentence'], ['____ I a good sailor?', 'Am', 'sentence'], ['Am I a ____?', 'girl', 'sentence'],
  ['Am I a____?', 'girl', 'sentence'], ['I____ a girl.', 'am', 'sentence'], ['I____a girl.', 'am', 'sentence'],
  ['I ____a girl.', 'am', 'sentence'], ['I___ a train!', 'see', 'sentence'], ['a____ apple', 'n', 'sentence'],
  ['i ____ a chair!', 'have', 'sentence'], ['I __ a boy, too.', 'am', 'sentence'], ['I _ a rain hat.', 'am', 'sentence'],
  ['Look at Maria. I ____ a bird.', 'see', 'sentence'],
  ['a_ apple', 'n', 'letter'], ['I_ is a dog.', 't', 'letter'], ['I_ this a cat?', 's', 'letter'], ['a_ (at)', 'n', 'letter'],
  ['It is a_ egg.', 'n', 'letter'], ['I a_ a girl.', 'm', 'letter'], ['a__ apple', 'nt', 'letter'], ['I_ a dog!', 'n', 'letter'],
  ['i_ a box', 'n', 'letter'], ['A_ apple a day.', 'n', 'letter'], ['_a', 'c', 'letter'], ['a_', 'n', 'letter'], ['I_', 't', 'letter'],
  ['_t', 'i', 'letter'], ['Look and complete: a____', 'pp', 'letter'], ['I _ a', 'n', 'letter'], ['a _ a', 'n', 'letter'],
  ['I _ e', 'c', 'letter'], ['a _ t', 'n', 'letter'], ['c _ t', 'a', 'letter'], ['d _ g', 'o', 'letter'], ['l _ g h t', 'i', 'letter'],
  ['s o _ p', 'u', 'letter'], ['_ i g', 'p', 'letter'], ['_e', 'b', 'letter'], ['r _ _ _ t', 'igh', 'letter'], ['b _ _ k', 'oo', 'letter'],
  ['a _ _ l e', 'pp', 'letter'], ['h _ _ s e', 'ou', 'letter'], ['banana: b a n _ n a', 'a', 'letter'],
  ['_ a', 'c', 'unresolved'], ['_ is a cat', 'It', 'unresolved'], ['I am ____.', 'happy', 'unresolved'],
];

const spec = (sentence: string, answer: string) =>
  buildEnglishFillSpec({ subject: 'english', kind: 'fill', sentence, options: [], answer });

const session = (sentence: string, answer: string) => {
  const lesson = { id: 'blank', ...parseLesson(JSON.stringify({ subject: 'english', questions: [{ kind: 'fill', sentence, answer, options: [], meaning: '补全单词', prompt: '缺哪个字母？' }] })) };
  const saved: string[] = [];
  const kit = readingKit(lesson, { focus: () => 1, onAnswer: (_q, a) => saved.push(a) });
  const say = (text: string) => { const turn = kit.resolveTurn(text, 1); kit.noteAudioDone(); return turn.kind === 'reply' ? turn.speak : turn.kind; };
  return { say, saved };
};

describe('F03 blank kinds', () => {
  it.each(ROWS)('"%s" (%s) is a %s', (sentence, answer, kind) => {
    const answerSpec = spec(sentence, answer);
    const mode = answerSpec.kind === 'english-fill' && answerSpec.mode === 'missing-letters';
    const found = !mode ? 'unresolved' : letterBlank({ sentence, options: [], answer, answerSpec }) ? 'letter' : 'sentence';
    expect(found).toBe(kind);
  });

  // As main: an ordinary reply is asked back in her words, and a yes stores them.
  it.each(ROWS.filter((row) => row[2] === 'sentence').flatMap((row) => ['I see', 'you are', 'bee'].map((heard) => [row[0], row[1], heard] as const)))(
    '"%s" (%s) takes "%s" as main does', (sentence, answer, heard) => {
      const s = session(sentence, answer);
      expect(s.say(heard)).toBe(`Did you say "${heard}"? Please tell me your answer clearly.`);
      s.say('yes');
      expect(s.saved).toEqual([heard]);
    });

  it.each(ROWS.filter((row) => row[2] === 'letter'))('"%s" (%s) asks about a heard letter name', (sentence, answer) => {
    const size = answer.length;
    const s = session(sentence, answer);
    const letters = Array(size).fill('J').join(', ');
    expect(s.say(Array(size).fill('jay').join(' '))).toBe(`Do you mean the letter${size > 1 ? 's' : ''} "${letters}"?`);
    expect(s.saved).toEqual([]);
  });
});

describe('F03 navigation after a sentence reply', () => {
  it.each(['I see 跳过！', 'I see 下一题。'])('on the last question "%s" is asked back, as main does', (heard) => {
    const s = session('I____ a snail.', 'see');
    expect(s.say(heard)).toBe('Did you say "I see"? Please tell me your answer clearly.');
    expect(s.saved).toEqual([]);
  });
});
