import { describe, expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';
import { relayToolAsk } from './letter-transcript';

const q = (sentence: string, answer: string) => ({ kind: 'fill', sentence, answer, options: [], meaning: '补全单词', prompt: '缺哪个字母？' });
const sheet = (sentence: string, answer: string): KeyedLesson =>
  ({ id: sentence, ...parseLesson(JSON.stringify({ subject: 'english', questions: [q(sentence, answer), q('z _ o', 'o')] })) });

// Turns are spoken, or check_answer when written "T:words"; what question 1 saved and what was said come back.
const talk = async (lesson: KeyedLesson, turns: readonly string[]) => {
  const saved: string[] = [];
  const said: string[] = [];
  let focus = 1;
  const kit = readingKit(lesson, { judgeAnswers: true, focus: () => focus, onAnswer: (n, a, v) => { if (n === 1) saved.push(`${a.toLowerCase()}:${v.right}`); } });
  for (const text of turns) {
    if (text.startsWith('T:')) {
      const [out] = await kit.run([{ callId: text, name: 'check_answer', args: { n: focus, answer: text.slice(2) } }]);
      relayToolAsk(kit, out!.output, focus);
      said.push(JSON.stringify(out!.output));
      continue;
    }
    const out = kit.resolveTurn(text, focus);
    if (out.kind === 'advance') focus = out.nextN;
    said.push(out.kind === 'advance' || out.kind === 'reply' ? out.speak : out.kind);
    kit.noteAudioDone();
  }
  return { saved, said };
};

const HAPPY = sheet('h a p p _', 'y');
const SOUP = sheet('s o _ p', 'u');
const WHYS = ['it\'s why', 'the letter why', 'why why', 'I think it\'s why', 'why please', 'um, why', '好的，it\'s why', '老师，why', 'why why why'];

describe('F03 the letter Y written as why', () => {
  it.each(WHYS)('"%s" is her right letter Y: first turn, letter open and check_answer', { meta: { guards: ['R233.180'], cases: [
    'F03 the letter Y written as why "it\'s why" is her right letter Y: first turn, letter open and check_answer',
    'F03 the letter Y written as why "the letter why" is her right letter Y: first turn, letter open and check_answer',
    'F03 the letter Y written as why "why why" is her right letter Y: first turn, letter open and check_answer',
    'F03 the letter Y written as why "I think it\'s why" is her right letter Y: first turn, letter open and check_answer',
    'F03 the letter Y written as why "why please" is her right letter Y: first turn, letter open and check_answer',
    'F03 the letter Y written as why "um, why" is her right letter Y: first turn, letter open and check_answer',
    'F03 the letter Y written as why "好的，it\'s why" is her right letter Y: first turn, letter open and check_answer',
    'F03 the letter Y written as why "老师，why" is her right letter Y: first turn, letter open and check_answer',
    'F03 the letter Y written as why "why why why" is her right letter Y: first turn, letter open and check_answer',
  ] } }, async (reply) => {
    for (const turns of [[reply, 'yes'], ['why', reply, 'yes'], [`T:${reply}`, 'yes'], ['why', `T:${reply}`, 'yes']]) {
      expect((await talk(HAPPY, turns)).saved, turns.join(' | ')).toEqual(['y:true']);
    }
  });

  it.each(['yes, why', 'yes, it\'s why', 'yes why yes'])('"%s" with the letter open records Y', { meta: { guards: ['R233.181'], cases: [
    'F03 the letter Y written as why "yes, why" with the letter open records Y',
    'F03 the letter Y written as why "yes, it\'s why" with the letter open records Y',
    'F03 the letter Y written as why "yes why yes" with the letter open records Y',
  ] } }, async (reply) => {
    for (const turns of [['why', reply], ['why', `T:${reply}`, 'yes']]) {
      expect((await talk(HAPPY, turns)).saved, turns.join(' | ')).toEqual(['y:true']);
    }
  });

  it('"it\'s why" where Y is wrong asks before saving, and "yes, why" then "yes" saves Y', { meta: { guards: ['R233.182'] } }, async () => {
    expect(await talk(SOUP, ['it\'s why'])).toMatchObject({ saved: [], said: ['The blank is the letter "Y". Right?'] });
    expect((await talk(SOUP, ['it\'s why', 'yes'])).saved).toEqual(['y:false']);
    expect(await talk(SOUP, ['yes, why', 'yes'])).toMatchObject({ saved: ['y:false'] });
  });

  it('records the word "why" itself', { meta: { guards: ['R233.183'] } }, async () => {
    expect((await talk(sheet('w h _', 'y'), ['it\'s why', 'yes'])).saved).toEqual(['why:true']);
  });
});

const ASKING = ['why is it y?', 'why is it right?', 'why is that right?', 'tell me why', 'why not', 'but why', 'why u', 'why u why?',
  'I don\'t know why', '为什么 why', '我不知道 why'];

describe('F03 a question with why in it', () => {
  it.each(ASKING)('"%s" stays a question: nothing saved, also with a letter open and by check_answer', { meta: { guards: ['R233.184'], cases: [
    'F03 a question with why in it "why is it y?" stays a question: nothing saved, also with a letter open and by check_answer',
    'F03 a question with why in it "why is it right?" stays a question: nothing saved, also with a letter open and by check_answer',
    'F03 a question with why in it "why is that right?" stays a question: nothing saved, also with a letter open and by check_answer',
    'F03 a question with why in it "tell me why" stays a question: nothing saved, also with a letter open and by check_answer',
    'F03 a question with why in it "why not" stays a question: nothing saved, also with a letter open and by check_answer',
    'F03 a question with why in it "but why" stays a question: nothing saved, also with a letter open and by check_answer',
    'F03 a question with why in it "why u" stays a question: nothing saved, also with a letter open and by check_answer',
    'F03 a question with why in it "why u why?" stays a question: nothing saved, also with a letter open and by check_answer',
    'F03 a question with why in it "I don\'t know why" stays a question: nothing saved, also with a letter open and by check_answer',
    'F03 a question with why in it "为什么 why" stays a question: nothing saved, also with a letter open and by check_answer',
    'F03 a question with why in it "我不知道 why" stays a question: nothing saved, also with a letter open and by check_answer',
  ] } }, async (reply) => {
    for (const lesson of [HAPPY, SOUP]) for (const turns of [[reply, 'yes'], [`T:${reply}`, 'yes']]) {
      expect((await talk(lesson, turns)).saved, turns.join(' | ')).toEqual([]);
    }
  });

  it('"why?" alone is read as before, and other blanks still take "it\'s why" as a question', { meta: { guards: ['R233.185'] } }, async () => {
    expect((await talk(HAPPY, ['why?', 'yes'])).saved).toEqual(['y:true']);
    const thank = sheet('Thank you. I thank ____.', 'you');
    expect(await talk(thank, ['it\'s why', 'yes'])).toMatchObject({ saved: [] });
    expect((await talk(thank, ['T:it\'s why'])).said[0]).toContain('她在提问');
  });
});

// Every letter name in every reply form ends as "bee" does for B, whatever that is.
const NAMED: ReadonlyArray<readonly [letter: string, name: string, sentence: string]> = [['a', 'ay', 'c _ t'], ['c', 'see', 'd u _ k'],
  ['d', 'dee', 'b i r _'], ['e', 'e', 'b _ d'], ['f', 'eff', '_ r o g'], ['g', 'gee', 'p i _'], ['h', 'aitch', 'c _ i n'], ['i', 'eye', 'f _ s h'],
  ['j', 'jay', '_ u m p'], ['k', 'kay', 'm i l _'], ['l', 'ell', 'm i _ k'], ['m', 'em', 's w i _'], ['n', 'en', 'b e a _'],
  ['o', 'oh', 'f _ x'], ['p', 'pea', 's o u _'], ['q', 'queue', '_ u e e n'], ['r', 'are', 'b i _ d'], ['s', 'ess', 'b u _'],
  ['t', 'tea', 'c a _'], ['u', 'you', 's o _ p'], ['v', 'vee', 'f i _ e'], ['w', 'double u', 's n o _'], ['x', 'ex', 'f o _'],
  ['y', 'why', 'h a p p _'], ['z', 'zee', '_ e b r a']];
const FORMS: ReadonlyArray<(x: string) => string> = [(x) => x, (x) => `yes, ${x}`, (x) => `yes, it's ${x}`, (x) => `it's ${x}`,
  (x) => `${x} ${x}`, (x) => `the letter ${x}`, (x) => `好的，it's ${x}`, (x) => `对，${x}`, (x) => `yes ${x} yes`, (x) => `I said ${x}`,
  (x) => `I mean ${x}`, (x) => `I think it's ${x}`, (x) => `um, ${x}`, (x) => `no, ${x}`, (x) => `${x} next`, (x) => `我觉得是 ${x}`,
  (x) => `${x} please`];

const outcomes = async ([letter, name, sentence]: readonly [string, string, string]) => {
  const lesson = sheet(sentence, letter);
  const all = FORMS.flatMap((form) => [[form(name), 'yes'], [name, form(name), 'yes'], [`T:${form(name)}`, 'yes'], [name, `T:${form(name)}`, 'yes']]);
  return Promise.all(all.map(async (turns, i) => `${i} ${(await talk(lesson, turns)).saved.join().replaceAll(`${letter}:`, '')}`));
};

it('F03 every letter name is taken alike in every reply form', { meta: { guards: ['R233.186'] }, timeout: 30_000 }, async () => {
  const bee = await outcomes(['b', 'bee', '_ i r d']);
  const differ = await Promise.all(NAMED.filter(([letter]) => letter !== 'e').map(async (one) => {
    const got = await outcomes(one);
    return got.flatMap((o, i) => (o === bee[i] ? [] : [`${one[1]}: ${o} not ${bee[i]}`]));
  }));
  expect(differ.flat()).toEqual([]);
});
