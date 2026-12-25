import { describe, expect, it } from 'vitest';
import { blankFills } from './blank-fills';
import { readBlankReply } from './blank-reply';
import { LETTER_NAMES } from './blank-words';
import type { BlankInfo } from './blank-parse';
import { assessReadingAnswer, buildEnglishFillSpec } from './reading-check';

const makeBlank = (sentence: string, answer: string, pattern: string, accepted: string[] = []): BlankInfo => {
  const filled = blankFills(sentence, pattern, answer, '', accepted);
  expect(filled.readings.length, `no readings for "${sentence}" / "${pattern}" / "${answer}"`).toBeGreaterThan(0);
  return { sentence, answer, accepted: filled.accepted, readings: filled.readings };
};

const ORDINALS_EN = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'] as const;
const ORDINALS_ZH = ['一', '二', '三', '四', '五', '六', '七', '八'] as const;
const BLANK_WORDS = ['blank', 'black', 'plank'] as const;

const ALL_SINGLE_OPENINGS = [
  ...BLANK_WORDS.flatMap((w) => [`${w} is`, `the ${w} is`, `first ${w} is`, `the first ${w} is`]),
  'letter is', 'the letter is', 'letter', 'first letter is', 'the first letter is', 'the first one is',
  '空格里填', '空格里是', '空格填', '空格是', '填', '这个空填',
  '第一个空填', '第一个空格填', '第一个空格里填', '第一个空是', '第一个字母是',
];

const oneLetterBlank = (letter: string): BlankInfo => makeBlank('It is x _ z.', letter, 'x_z');

const spellingsByLetter = (): Map<string, string[]> => {
  const map = new Map<string, string[]>();
  for (const [sp, ch] of LETTER_NAMES) {
    map.set(ch, [...(map.get(ch) ?? []), sp === 'double-u' ? 'double u' : sp]);
  }
  return map;
};

const checkOpening = (right: BlankInfo, wrong: BlankInfo, ch: string, sp: string, op: string): string[] => {
  const out: string[] = [];
  const said = `${op} ${sp}`;
  const gotRight = readBlankReply(right, said);
  if (gotRight.kind !== 'right' || gotRight.answer !== ch) out.push(`RIGHT ${ch} | "${said}" -> ${JSON.stringify(gotRight)}`);
  const gotWrong = readBlankReply(wrong, said);
  const plain = /^[a-z]$/i.test(sp);
  if (gotWrong.kind !== 'letters' || gotWrong.letters !== ch || gotWrong.plain !== plain) {
    out.push(`WRONG | "${said}" -> ${JSON.stringify(gotWrong)}`);
  }
  return out;
};

const checkLetterMatrix = (ch: string, byLetter: Map<string, string[]>): string[] => {
  const right = oneLetterBlank(ch);
  const wrong = oneLetterBlank(ch === 'a' ? 'b' : 'a');
  const spellings = [ch, ch.toUpperCase(), ...(byLetter.get(ch) ?? [])];
  return spellings.flatMap((sp) => ALL_SINGLE_OPENINGS.flatMap((op) => checkOpening(right, wrong, ch, sp, op)));
};

const checkOrdinalBounds = (catBlank: BlankInfo): void => {
  for (let i = 1; i < ORDINALS_EN.length; i++) {
    const [oe, oz] = [ORDINALS_EN[i]!, ORDINALS_ZH[i]!];
    const cases = [
      `the ${oe} blank is U`, `the ${oe} one is U`, `the ${oe} letter is U`,
      `第${oz}个空填 U`, `第${oz}个空格填 U`, `第${oz}个空格里填 U`, `第${oz}个空是 U`, `第${oz}个字母是 U`,
    ];
    for (const c of cases) expect(readBlankReply(catBlank, c), c).toEqual({ kind: 'unclear' });
  }
};

const checkYesNoRefusal = (catBlank: BlankInfo): void => {
  expect(['no', 'unclear']).toContain(readBlankReply(catBlank, 'the blank is not A').kind);
  expect(readBlankReply(catBlank, 'yes, the blank is O')).toEqual(readBlankReply(catBlank, 'yes, the letter is O'));
  expect(readBlankReply(catBlank, 'yes, the blank is O')).toEqual({ kind: 'yes', letters: 'o' });
  expect(readBlankReply(catBlank, 'no, the blank is U')).toEqual(readBlankReply(catBlank, 'no, the letter is U'));
  expect(readBlankReply(catBlank, 'no, the blank is U')).toEqual({ kind: 'no', letters: 'u' });
  expect(readBlankReply(catBlank, 'yes, the blank is A')).toEqual(readBlankReply(catBlank, 'yes, the letter is A'));
  expect(readBlankReply(catBlank, 'no, the blank is A')).toEqual(readBlankReply(catBlank, 'no, the letter is A'));
};

const checkPoliteAndRight = (catBlank: BlankInfo, funBlank: BlankInfo, milkBlank: BlankInfo): void => {
  expect(readBlankReply(milkBlank, 'el')).toEqual({ kind: 'letters', letters: 'l', plain: false });
  expect(readBlankReply(funBlank, 'you')).toEqual({ kind: 'letters', letters: 'u', plain: false });
  expect(readBlankReply(funBlank, 'um, the blank is you')).toEqual({ kind: 'right', answer: 'u' });
  expect(readBlankReply(funBlank, 'the blank is you, please')).toEqual({ kind: 'right', answer: 'u' });
  expect(readBlankReply(funBlank, 'the blank is you, teacher')).toEqual({ kind: 'right', answer: 'u' });
  expect(readBlankReply(funBlank, 'the blank is you 老师')).toEqual({ kind: 'right', answer: 'u' });
  expect(readBlankReply(funBlank, '老师，空格里填 you')).toEqual({ kind: 'right', answer: 'u' });
  expect(readBlankReply(catBlank, 'the blank is cat')).toEqual({ kind: 'right', answer: 'cat' });
  expect(readBlankReply(catBlank, 'the letter is A')).toEqual({ kind: 'right', answer: 'a' });
  expect(readBlankReply(catBlank, 'the blank is c a t')).toEqual({ kind: 'right', answer: 'cat' });
};

const checkQuestionsAndWhy = (catBlank: BlankInfo, funBlank: BlankInfo): void => {
  expect(readBlankReply(funBlank, 'the blank is you?')).toEqual({ kind: 'letters', letters: 'u', plain: false, asking: true });
  expect(readBlankReply(funBlank, '空格里填 you 吗')).toEqual({ kind: 'letters', letters: 'u', plain: false, asking: true });
  expect(readBlankReply(catBlank, 'the blank is A?')).toEqual({ kind: 'letters', letters: 'a', plain: false, asking: true });
  expect(readBlankReply(catBlank, 'the blank is O?')).toEqual({ kind: 'letters', letters: 'o', plain: false, asking: true });
  expect(readBlankReply(catBlank, 'the blank is why?')).toEqual({ kind: 'letters', letters: 'y', plain: false, asking: true });
  expect(readBlankReply(catBlank, 'the blank is why')).toEqual({ kind: 'letters', letters: 'y', plain: false });
  expect(readBlankReply(oneLetterBlank('y'), 'the blank is why')).toEqual({ kind: 'right', answer: 'y' });
  expect(readBlankReply(catBlank, 'the blank is good')).toEqual({ kind: 'unclear' });
  expect(readBlankReply(catBlank, '空格里填 good')).toEqual({ kind: 'unclear' });
};

const checkFramingTails = (catBlank: BlankInfo, houseBlank: BlankInfo): void => {
  for (const tail of ['可能吧', '吧', '我想', '应该是', '呀']) {
    for (const p of ['', '。', '？']) {
      for (const [b, s] of [[catBlank, `对，空格里填O，${tail}${p}`], [catBlank, `yes, the blank is O, ${tail}${p}`], [houseBlank, `yes, the first blank is A, the second blank is I, ${tail}${p}`]] as const) {
        expect(readBlankReply(b, s).kind, s).not.toBe('yes');
      }
    }
  }
  for (const s of ['对，空格里填O', 'yes, the blank is O', 'yes, the blank is O, please', '对，空格里填O，老师', 'yes, the blank is O, 老师']) {
    expect(readBlankReply(catBlank, s), s).toEqual({ kind: 'yes', letters: 'o' });
  }
  expect(readBlankReply(houseBlank, 'yes, the first blank is A, the second blank is I, 老师')).toEqual({ kind: 'yes', letters: 'ai' });
};

const typedCat = (said: string) => {
  const sentence = 'It is a c _ t.';
  const answerSpec = buildEnglishFillSpec({ subject: 'english', kind: 'fill', sentence, options: [], answer: 'a' });
  const got = assessReadingAnswer({ sentence, options: [], answer: 'a', answerSpec }, said);
  return got.kind === 'verdict' ? got.verdict.right : got.kind;
};

describe('T112b: openings and answer format', () => {
  const catBlank = makeBlank('It is a c _ t.', 'a', 'c_t', ['cat']);
  const funBlank = makeBlank('It is f _ n.', 'u', 'f_n', ['fun']);
  const milkBlank = makeBlank('Drink m i _ k.', 'l', 'mi_k', ['milk']);
  const houseBlank = makeBlank('It is a h _ _ s e.', 'ou', 'h__se', ['house']);

  it('reads every letter and listed spelling after every opening (right and wrong)', { meta: { guards: ['R310.1'] } }, () => {
    const byLetter = spellingsByLetter();
    const failures = 'abcdefghijklmnopqrstuvwxyz'.split('').flatMap((ch) => checkLetterMatrix(ch, byLetter));
    expect(failures, failures.slice(0, 20).join('\n')).toEqual([]);
  });

  it('keeps bare letter names as questions and enforces refusal, yes/no, junk and ordinal bounds', { meta: { guards: ['R310.2'] } }, () => {
    checkPoliteAndRight(catBlank, funBlank, milkBlank);
    checkQuestionsAndWhy(catBlank, funBlank);
    checkYesNoRefusal(catBlank);
    checkOrdinalBounds(catBlank);
  });

  it('never confirms a Chinese framing tail as yes while keeping clear and polite forms', { meta: { guards: ['R310.25'] } }, () => {
    checkFramingTails(catBlank, houseBlank);
  });

  it('keeps typed replies out of the spoken answer format', { meta: { guards: ['R310.28'] } }, () => {
    for (const start of ['the blank is ', 'the black is ', 'the first blank is ', 'yes, the blank is ', 'um, the blank is ']) {
      for (const end of ['', '?', '，没错吧', '，可以吧', '，可能吧', '呢', ', is that right']) expect(typedCat(`${start}O${end}`), `${start}O${end}`).toBe('none');
    }
    for (const said of ['a', 'cat', 'the letter is A', '空格里填 A']) expect(typedCat(said), said).toBe(true);
    for (const said of ['o', 'the letter is O', '空格里填 O', 'b 对吗？']) expect(typedCat(said), said).toBe(false);
  });
});
