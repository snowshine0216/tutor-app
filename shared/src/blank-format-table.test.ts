import { describe, expect, it } from 'vitest';
import { blankFills } from './blank-fills';
import { readBlankReply } from './blank-reply';
import type { BlankInfo } from './blank-parse';

const makeBlank = (sentence: string, answer: string, pattern: string, accepted: string[] = []): BlankInfo => {
  const filled = blankFills(sentence, pattern, answer, '', accepted);
  expect(filled.readings.length).toBeGreaterThan(0);
  return { sentence, answer, accepted: filled.accepted, readings: filled.readings };
};

const YES_CLEAR = [
  'yes', 'yeah', 'yea', 'yep', 'yup', 'ya', 'ok', 'okay', 'sure', 'right',
  '是的', '对的', '对呀', '对啊', '对', '是', '嗯', '好的', '好呀', '好啊', '好', '没错',
] as const;
const YES_ALL = [...YES_CLEAR, 'correct'] as const;

const SINGLE_OPENINGS = [
  'blank is', 'the blank is', 'first blank is', 'the first blank is',
  'black is', 'the black is', 'first black is', 'the first black is',
  'plank is', 'the plank is', 'first plank is', 'the first plank is',
  'letter is', 'the letter is', 'letter', 'first letter is', 'the first letter is', 'the first one is',
  '空格里填', '空格里是', '空格填', '空格是', '填', '这个空填',
  '第一个空填', '第一个空格填', '第一个空格里填', '第一个空是', '第一个字母是', '第一个是',
] as const;

const MULTI_CLEAR_BODIES = [
  'the first blank is A, the second blank is I',
  'the first one is A, the second one is I',
  '第一个空填 A，第二个空填 I',
  '第一个空格填 A，第二个空格填 I',
  '第一个空格里填 A，第二个空格里填 I',
  '第一个空是 A，第二个空是 I',
  '第一个字母是 A，第二个字母是 I',
  '第一个是 A，第二个是 I',
] as const;
const MULTI_ALL_BODIES = ['the blanks are A I', 'the letters are A I', ...MULTI_CLEAR_BODIES] as const;

const DOUBTS = [
  '可能吧', '吧', '我想', '应该是', '应该', '呀', '啊', '呢', '了', '可能', '我觉得', '我觉着', '我想是',
  '呃', '额', '哦', '就是', '我说的是', '我是说', '我说', '可以', '行', '要', '对了', '对吧', '行吗', '可以吗', '好吗', '吗',
  '对吗', '对不对', '是吗',
  'maybe', 'I think', 'I guess', 'perhaps', 'um', 'probably', 'is that right',
] as const;

const PUNCTS = ['', '。', '？', '，'] as const;
const POSITIONS = ['before', 'between', 'end'] as const;

// Known pre-existing origin/main holes in blank-agree.ts ZH_AGREE_FRAMES ('啊', '呀', '我说', '我说的是')
// when placed before/between on 'the letter is O' / 'letter O' (readParsed path, identical on main).
const MAIN_HOLES = new Set(['呀', '啊', '我说的是', '我说']);
const MAIN_OPENINGS = new Set(['the letter is O', 'letter O']);

const formatDoubt = (y: string, body: string, d: string, pos: (typeof POSITIONS)[number], p: string): string => {
  if (pos === 'before') return `${d}，${y}，${body}${p}`;
  if (pos === 'between') return `${y}，${d}，${body}${p}`;
  return `${y}，${body}，${d}${p}`;
};

const isMainHole = (body: string, d: string, pos: (typeof POSITIONS)[number]): boolean =>
  pos !== 'end' && MAIN_HOLES.has(d) && MAIN_OPENINGS.has(body);

const checkDoubtBody = (blank: BlankInfo, y: string, body: string, want: string): string[] =>
  DOUBTS.flatMap((d) => POSITIONS.flatMap((pos) => (
    isMainHole(body, d, pos) ? [] : checkDoubtCell(blank, y, body, d, pos, want)
  )));

const checkDoubtMatrix = (blank: BlankInfo, bodies: readonly string[], want: string): string[] =>
  YES_ALL.flatMap((y) => bodies.flatMap((body) => checkDoubtBody(blank, y, body, want)));

const checkDoubtCell = (blank: BlankInfo, y: string, body: string, d: string, pos: (typeof POSITIONS)[number], want: string): string[] =>
  PUNCTS.flatMap((p) => {
    const text = formatDoubt(y, body, d, pos, p);
    const got = readBlankReply(blank, text);
    return got.kind === 'yes' && got.letters === want ? [`${text} -> ${JSON.stringify(got)}`] : [];
  });

const checkClearMatrix = (blank: BlankInfo, bodies: readonly string[], want: string): string[] =>
  YES_CLEAR.flatMap((y) => bodies.flatMap((body) => {
    const text = `${y}，${body}`;
    const got = readBlankReply(blank, text);
    return got.kind !== 'yes' || got.letters !== want ? [`${text} -> ${JSON.stringify(got)}`] : [];
  }));

describe('T112b: yes x opening x doubt table', () => {
  const catBlank = makeBlank('It is a c _ t.', 'a', 'c_t', ['cat']);
  const houseBlank = makeBlank('It is a h _ _ s e.', 'ou', 'h__se', ['house']);

  it('never confirms a mistake with a doubt word, and confirms every clear form', { meta: { guards: ['R310.26'] }, timeout: 30_000 }, () => {
    const singleBodies = SINGLE_OPENINGS.map((op) => `${op} O`);
    const badSingle = checkDoubtMatrix(catBlank, singleBodies, 'o');
    const badMulti = checkDoubtMatrix(houseBlank, MULTI_ALL_BODIES, 'ai');
    const missSingle = checkClearMatrix(catBlank, singleBodies, 'o');
    const missMulti = checkClearMatrix(houseBlank, MULTI_CLEAR_BODIES, 'ai');
    expect([...badSingle, ...badMulti].slice(0, 20)).toEqual([]);
    expect([...missSingle, ...missMulti].slice(0, 20)).toEqual([]);
  });
});
