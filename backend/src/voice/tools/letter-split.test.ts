import { judgeReading, readAsMain } from '@tutor/shared';
import { describe, expect, it } from 'vitest';
import { parseLesson, type KeyedLesson, type KeyedQuestion } from '../../brain/reading';
import { readingKit } from './reading';

// F03 independent grade: speech recognition may write a right answer in two pieces ("ice cream", "cat S"). Whatever
// main's checker accepts, at once or after asking back, is recorded as right and never as a mistake.
const BLANKS = [['s o _ p', 'u', 'soup'], ['_ i g', 'p', 'pig'], ['c _ t', 'a', 'cat'], ['i c e c r _ a m', 'e', 'icecream'],
  ['g o o d b _ e', 'y', 'goodbye'], ['r a i n b _ w', 'o', 'rainbow'], ['b e d r _ o m', 'o', 'bedroom'],
  ['a _ _ l e', 'pp', 'apple'], ['b _ _ k', 'oo', 'book'], ['f o o t b _ l l', 'a', 'football'],
  // Words whose second piece sounds like a hesitation: "sunflow er", "dr um".
  ['w a t _ r', 'e', 'water'], ['s i s t _ r', 'e', 'sister'], ['s u n f l o w _ r', 'e', 'sunflower'], ['t i g _ r', 'e', 'tiger'],
  ['n u m b _ r', 'e', 'number'], ['d r _ m', 'u', 'drum'], ['h _ r', 'e', 'her'],
  ['I have two cat_.', 's', 'cats'], ['I see two dog_.', 's', 'dogs'], ['She like_ milk.', 's', 'likes']] as const;
const NAMES: Record<string, string> = { a: 'ay', e: 'ee', o: 'oh', p: 'pea', s: 'ess', u: 'you', y: 'why' };

// One sheet per blank: a sheet holds no more than 15 questions.
const sheetOf = ([sentence, answer, word]: (typeof BLANKS)[number]): KeyedLesson => ({ id: word, ...parseLesson(JSON.stringify({ subject: 'english', questions: [
  { kind: 'fill', sentence, answer, accepted: [word], options: [], meaning: '补全单词', prompt: '缺哪个字母？' },
  { kind: 'fill', sentence: 'z _ o', answer: 'o', options: [], meaning: '补全单词', prompt: '缺哪个字母？' }] })) });
const lessons = BLANKS.map(sheetOf);

// Every place the completed word can break, and the word followed by the letter or its name.
const pieces = (word: string, key: string) => [
  ...Array.from({ length: word.length - 1 }, (_, i) => `${word.slice(0, i + 1)} ${word.slice(i + 1)}`),
  `${word} ${key.toUpperCase()}`, `${word.slice(0, -1)} ${word.slice(-1).toUpperCase()}`, `${word} ${NAMES[key[0]!]}`,
];

const numberOf = (word: string) => BLANKS.findIndex(([, , w]) => w === word) + 1;

// Right by main's checker: graded right, asked back and then right, or judged right as said ("a pple").
const acceptedByMain = (q: KeyedQuestion, said: string) => {
  if (judgeReading(q, said)?.right) return true;
  const a = readAsMain(q, said);
  if (a.kind === 'verdict') return a.verdict.right;
  return a.kind === 'confirm' && a.reason !== 'ambiguous' && Boolean(judgeReading(q, a.candidate)?.right);
};

const session = (n: number) => {
  const saved: boolean[] = [];
  const kit = readingKit(lessons[n - 1]!, { focus: () => 1, onAnswer: (_q, _a, v) => saved.push(v.right) });
  const turn = (text: string) => { const out = kit.resolveTurn(text, 1); kit.noteAudioDone(); return out; };
  return { kit, saved, turn };
};

const run = async (n: number, reply: string, opener: string, tool: boolean) => {
  const { kit, saved, turn: say } = session(n);
  if (opener) say(opener);
  if (tool) await kit.run([{ callId: reply, name: 'check_answer', args: { n: 1, answer: reply } }]);
  else say(reply);
  say('yes');
  return saved;
};

// Each reply on the first turn and with a wrong letter open, spoken and through check_answer.
const ways = (n: number, reply: string, size: number) => ['', Array(size).fill('jay').join(' ')]
  .flatMap((opener) => [false, true].map((tool) => [n, reply, opener, tool] as const));

const casesOf = ([, key, word]: (typeof BLANKS)[number], i: number) => pieces(word, key)
  .filter((reply) => acceptedByMain(lessons[i]!.questions[0]!, reply))
  .flatMap((reply) => ways(i + 1, reply, key.length));

const CASES = BLANKS.flatMap(casesOf);

describe('F03 a right answer in two pieces', () => {
  it('is something main accepts for every blank here', { meta: { guards: ['R233.148'] } }, () => {
    expect(new Set(CASES.map(([n]) => n)).size).toBe(BLANKS.length);
  });

  it('is recorded as right and never as a mistake, first turn and with a letter open', { meta: { guards: ['R233.149'] } }, async () => {
    const results = await Promise.all(CASES.map(async (c) => ({ c, saved: await run(...c) })));
    expect(results.filter(({ saved }) => !saved.includes(true) || saved.includes(false))
      .map(({ c: [n, reply, opener, tool], saved }) => `${n}|${opener}|${reply}|${tool ? 'tool' : 'spoken'} -> ${saved.join() || '-'}`)).toEqual([]);
  });

  it.each([[4, 'ice cream', 'ice cream'], [5, 'good bye', 'good bye'], [18, 'cat S', 'cat S'], [6, 'um, rain bow', 'rain bow']])(
    'question %i, "%s" is asked back as main does, also with a letter open', { meta: { guards: ['R233.150'], cases: ['F03 a right answer in two pieces question 4, "ice cream" is asked back as main does, also with a letter open', 'F03 a right answer in two pieces question 5, "good bye" is asked back as main does, also with a letter open', 'F03 a right answer in two pieces question 18, "cat S" is asked back as main does, also with a letter open', 'F03 a right answer in two pieces question 6, "um, rain bow" is asked back as main does, also with a letter open'] } }, (n, reply, heard) => {
      for (const opener of ['', 'jay']) {
        const { turn } = session(n);
        if (opener) turn(opener);
        expect(turn(reply)).toMatchObject({ speak: `Did you say "${heard}"? Please tell me your answer clearly.` });
      }
    });

  // Spoken, main asks back the words before "next"; through check_answer it does not, so neither do we.
  it.each([[1, 'so up next'], [4, 'ice cream，下一题'], [8, 'ap ple 跳过']])('question %i, "%s" with a letter open is recorded as right', { meta: { guards: ['R233.151'], cases: ['F03 a right answer in two pieces question 1, "so up next" with a letter open is recorded as right', 'F03 a right answer in two pieces question 4, "ice cream，下一题" with a letter open is recorded as right', 'F03 a right answer in two pieces question 8, "ap ple 跳过" with a letter open is recorded as right'] } }, async (n, reply) => {
    expect(await run(n, reply, Array(n === 8 ? 2 : 1).fill('jay').join(' '), false)).toEqual([true]);
  });

  it.each([['rainbow', 'um, rain bow'], ['rainbow', 'rain bow um'], ['sunflower', 'sunflow er um'], ['sunflower', 'um, sunflow er'],
    ['drum', 'dr um um'], ['water', 'the wat er'],
    ['sister', 'si st er'], ['water', 'wa t er']])('%s: "%s" is recorded as right, spoken and by check_answer', { meta: { guards: ['R233.152'], cases: ['F03 a right answer in two pieces rainbow: "um, rain bow" is recorded as right, spoken and by check_answer', 'F03 a right answer in two pieces rainbow: "rain bow um" is recorded as right, spoken and by check_answer', 'F03 a right answer in two pieces sunflower: "sunflow er um" is recorded as right, spoken and by check_answer', 'F03 a right answer in two pieces sunflower: "um, sunflow er" is recorded as right, spoken and by check_answer', 'F03 a right answer in two pieces drum: "dr um um" is recorded as right, spoken and by check_answer', 'F03 a right answer in two pieces water: "the wat er" is recorded as right, spoken and by check_answer', 'F03 a right answer in two pieces sister: "si st er" is recorded as right, spoken and by check_answer', 'F03 a right answer in two pieces water: "wa t er" is recorded as right, spoken and by check_answer'] } }, async (word, reply) => {
    const n = numberOf(word);
    for (const [, , opener, tool] of ways(n, reply, 1)) expect(await run(n, reply, opener, tool)).toEqual([true]);
  });

  it.each(['er', 'um', 'um er'])('a bare "%s" is a hesitation: the same letter is asked again and nothing is saved', { meta: { guards: ['R233.153'], cases: ['F03 a right answer in two pieces a bare "er" is a hesitation: the same letter is asked again and nothing is saved', 'F03 a right answer in two pieces a bare "um" is a hesitation: the same letter is asked again and nothing is saved', 'F03 a right answer in two pieces a bare "um er" is a hesitation: the same letter is asked again and nothing is saved'] } }, (heard) => {
    for (const word of ['sunflower', 'drum']) {
      const { saved, turn } = session(numberOf(word));
      turn('jay');
      expect(turn(heard)).toMatchObject({ speak: 'Do you mean the letter "J"?' });
      expect(saved).toEqual([]);
    }
  });

  // main grades "pple" wrong at once here; the question mark is inside her reply.
  it.each(['a pple? right', 'a pple? please', 'a pple? is that right'])('apple: "%s" is recorded as right, spoken and by check_answer', { meta: { guards: ['R233.154'], cases: ['F03 a right answer in two pieces apple: "a pple? right" is recorded as right, spoken and by check_answer', 'F03 a right answer in two pieces apple: "a pple? please" is recorded as right, spoken and by check_answer', 'F03 a right answer in two pieces apple: "a pple? is that right" is recorded as right, spoken and by check_answer'] } }, async (reply) => {
    for (const [n, said, opener, tool] of ways(numberOf('apple'), reply, 2)) expect(await run(n, said, opener, tool)).toEqual([true]);
  });

  it.each([[4, 'ice crime'], [6, 'rain bough'], [18, 'cat F']])('question %i, the wrong "%s" still asks which letter', { meta: { guards: ['R233.155'], cases: ['F03 a right answer in two pieces question 4, the wrong "ice crime" still asks which letter', 'F03 a right answer in two pieces question 6, the wrong "rain bough" still asks which letter', 'F03 a right answer in two pieces question 18, the wrong "cat F" still asks which letter'] } }, (n, reply) => {
    expect(session(n).turn(reply)).toMatchObject({ speak: 'Which letter is missing? Just tell me the letter.' });
  });
});

const WHICH = 'Which letter is missing? Just tell me the letter.';

// L1 rule 9: letters named one by one are never joined into a letter's name ("b e" is not B).
describe('F03 letters said separately', () => {
  it.each([['water', 'b e'], ['water', 'b, e'], ['water', 'B E'], ['water', 'P e a'], ['water', 'I think b e.'], ['water', 'P e a.'], ['water', 'b E，a.'], ['water', 'B, e E.'], ['drum', 'P e a?'],
    ['drum', 'b e'], ['drum', 'P e a'], ['drum', 'y o u'], ['soup', 'y o u'], ['soup', 'Y, O, U'], ['soup', 'o h']])(
    '%s: "%s" asks which letter, spoken and by check_answer, and a later yes saves nothing', { meta: { guards: ['R233.156'], cases: ['F03 letters said separately water: "b e" asks which letter, spoken and by check_answer, and a later yes saves nothing', 'F03 letters said separately water: "b, e" asks which letter, spoken and by check_answer, and a later yes saves nothing', 'F03 letters said separately water: "B E" asks which letter, spoken and by check_answer, and a later yes saves nothing', 'F03 letters said separately water: "P e a" asks which letter, spoken and by check_answer, and a later yes saves nothing', 'F03 letters said separately water: "I think b e." asks which letter, spoken and by check_answer, and a later yes saves nothing', 'F03 letters said separately water: "P e a." asks which letter, spoken and by check_answer, and a later yes saves nothing', 'F03 letters said separately water: "b E，a." asks which letter, spoken and by check_answer, and a later yes saves nothing', 'F03 letters said separately water: "B, e E." asks which letter, spoken and by check_answer, and a later yes saves nothing', 'F03 letters said separately drum: "P e a?" asks which letter, spoken and by check_answer, and a later yes saves nothing', 'F03 letters said separately drum: "b e" asks which letter, spoken and by check_answer, and a later yes saves nothing', 'F03 letters said separately drum: "P e a" asks which letter, spoken and by check_answer, and a later yes saves nothing', 'F03 letters said separately drum: "y o u" asks which letter, spoken and by check_answer, and a later yes saves nothing', 'F03 letters said separately soup: "y o u" asks which letter, spoken and by check_answer, and a later yes saves nothing', 'F03 letters said separately soup: "Y, O, U" asks which letter, spoken and by check_answer, and a later yes saves nothing', 'F03 letters said separately soup: "o h" asks which letter, spoken and by check_answer, and a later yes saves nothing'] } }, async (word, reply) => {
      for (const [n, said, opener, tool] of ways(numberOf(word), reply, 1)) {
        const { kit, saved, turn } = session(n);
        if (opener) turn(opener);
        const out = tool ? await kit.run([{ callId: said, name: 'check_answer', args: { n: 1, answer: said } }]) : turn(said);
        expect(JSON.stringify(out)).toContain(WHICH);
        turn('yes');
        expect(saved).toEqual([]);
      }
    });

  it.each([['water', 'w a t e r'], ['water', 'wat er'], ['bedroom', 'b e d r o o m'], ['bedroom', 'b e d room'], ['soup', 's o u p']])(
    '%s: "%s" is still the whole word', { meta: { guards: ['R233.157'], cases: ['F03 letters said separately water: "w a t e r" is still the whole word', 'F03 letters said separately water: "wat er" is still the whole word', 'F03 letters said separately bedroom: "b e d r o o m" is still the whole word', 'F03 letters said separately bedroom: "b e d room" is still the whole word', 'F03 letters said separately soup: "s o u p" is still the whole word'] } }, async (word, reply) => {
      for (const [n, said, opener, tool] of ways(numberOf(word), reply, 1)) expect(await run(n, said, opener, tool)).toContain(true);
    });

  it.each([['apple', 'P P', 'pp'], ['soup', 'u u', 'u'], ['water', 'e e', 'e']])('%s: "%s" is still graded as her letters', { meta: { guards: ['R233.158'], cases: ['F03 letters said separately apple: "P P" is still graded as her letters', 'F03 letters said separately soup: "u u" is still graded as her letters', 'F03 letters said separately water: "e e" is still graded as her letters'] } }, (word, reply, saved) => {
    const { turn } = session(numberOf(word));
    turn(Array(word === 'apple' ? 2 : 1).fill('jay').join(' '));
    expect(turn(reply)).toMatchObject({ speak: `Great job, "${saved}" is right! Shall we do the next one?` });
  });

  it.each([['apple', 'B B', 'letters "B, B"'], ['soup', 'a a', 'letter "A"'], ['water', 'j j', 'letter "J"']])(
    '%s: "%s" is still asked about as said', { meta: { guards: ['R233.159'], cases: ['F03 letters said separately apple: "B B" is still asked about as said', 'F03 letters said separately soup: "a a" is still asked about as said', 'F03 letters said separately water: "j j" is still asked about as said'] } }, (word, reply, asked) => {
      expect(session(numberOf(word)).turn(reply)).toMatchObject({ speak: `Do you mean the ${asked}?` });
    });
});
