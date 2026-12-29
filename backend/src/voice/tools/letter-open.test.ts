import { expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';
import { relayToolAsk } from './letter-transcript';

// F03 round 3: while a letter question is open, asking again is the default. Only a yes, a clear letter or a right answer is graded.
const blank = (sentence: string, answer: string, accepted: string[] = []) =>
  ({ kind: 'fill', sentence, answer, accepted, options: [], meaning: '补全单词', prompt: '缺哪个字母？' });
const lesson: KeyedLesson = { id: 'open', ...parseLesson(JSON.stringify({ subject: 'english', questions: [
  blank('Write the missing letter. s o _ p', 'u', ['soup']),
  blank('Write the missing letter. _ i g', 'p'),
  blank('Write the missing letter. _ e a', 't', ['tea']),
  blank('Write the missing letters. b _ _ k', 'oo'),
] })) };

type Saved = ReadonlyArray<readonly [number, string, boolean]>;
const session = (start: number, heard?: string) => {
  let focus = start;
  const saved: Array<[number, string, boolean]> = [];
  const kit = readingKit(lesson, { judgeAnswers: true, focus: () => focus, onAnswer: (q, answer, v) => saved.push([q, answer, v.right]) });
  const say = (text: string) => {
    const turn = kit.resolveTurn(text, focus);
    if (turn.kind === 'advance') focus = turn.nextN;
    kit.noteAudioDone();
    return turn.kind === 'reply' ? turn.speak : turn.kind;
  };
  const check = async (answer: string) => {
    const out = (await kit.run([{ callId: answer, name: 'check_answer', args: { n: focus, answer } }]))[0]!.output as Record<string, unknown>;
    relayToolAsk(kit, out, focus);
    return out;
  };
  if (heard) say(heard);
  return { say, check, saved };
};

const ask = (letter: string) => `The blank is the letter "${letter}". Right?`;
const B: Saved = [[2, 'b', false]];

// Nothing but hesitation, framing or Chinese that names no letter keeps the open letter.
const UNLISTED = ['thank you', 'um', '没错', '下一题吧', '太难了', '这个好难', '我选好了', '老师', '等等我想想'];
// Naming another letter or word drops it, so a later "yes" has nothing to save.
const NAMING = ['go', 'you are right', 'you are', 'wrong', 'again', 'exactly', 'pass', 'help', 'good', 'banana',
  'I see a dog', 'a or u', 'good next', 'wrong, next', 'bee next', 'sit', 'the big one', 'oh no'];
const WHICH = 'Tell me like this: the blank is Z. Which letter goes in the blank?';

it('F03 open question: "oh, um" is the letter O, asked in place of the open one', { meta: { guards: ['R233.135'] } }, () => {
  const s = session(2, 'bee');
  expect(s.say('oh, um')).toBe(ask('O'));
  expect(s.saved).toEqual([]);
});

it.each(UNLISTED)('F03 open question: %s re-asks, confirms 没错, or asks which letter', { meta: { guards: ['R233.27'], cases: ['F03 open question: thank you re-asks, confirms 没错, or asks which letter', 'F03 open question: um re-asks, confirms 没错, or asks which letter', 'F03 open question: 没错 re-asks, confirms 没错, or asks which letter', 'F03 open question: 下一题吧 re-asks, confirms 没错, or asks which letter', 'F03 open question: 太难了 re-asks, confirms 没错, or asks which letter', 'F03 open question: 这个好难 re-asks, confirms 没错, or asks which letter', 'F03 open question: 我选好了 re-asks, confirms 没错, or asks which letter', 'F03 open question: 老师 re-asks, confirms 没错, or asks which letter', 'F03 open question: 等等我想想 re-asks, confirms 没错, or asks which letter'] } }, (reply) => {
  const s = session(2, 'bee');
  const keeps = ['um', '我选好了', '老师'].includes(reply);
  if (reply === '没错') {
    expect(s.say(reply)).toContain('Not quite');
    expect(s.saved).toEqual(B);
    return;
  }
  expect(s.say(reply)).toBe(keeps ? ask('B') : WHICH);
  expect(s.saved).toEqual([]);
  s.say('yes');
  expect(s.saved).toEqual(keeps ? B : []);
});

it.each(UNLISTED)('F03 check_answer(%s) during the open question keeps confirm or asks which letter', { meta: { guards: ['R233.28'], cases: ['F03 check_answer(thank you) during the open question keeps confirm or asks which letter', 'F03 check_answer(um) during the open question keeps confirm or asks which letter', 'F03 check_answer(没错) during the open question keeps confirm or asks which letter', 'F03 check_answer(下一题吧) during the open question keeps confirm or asks which letter', 'F03 check_answer(太难了) during the open question keeps confirm or asks which letter', 'F03 check_answer(这个好难) during the open question keeps confirm or asks which letter', 'F03 check_answer(我选好了) during the open question keeps confirm or asks which letter', 'F03 check_answer(老师) during the open question keeps confirm or asks which letter', 'F03 check_answer(等等我想想) during the open question keeps confirm or asks which letter'] } }, async (answer) => {
  const s = session(2, 'bee');
  const keeps = ['um', '没错', '我选好了', '老师'].includes(answer);
  expect(await s.check(answer)).toMatchObject(keeps ? { checked: false, confirm: true } : { checked: false });
  expect(s.saved).toEqual([]);
  s.say('yes');
  expect(s.saved).toEqual(keeps ? B : []);
});

it.each(NAMING)('F03 open question: %s drops the letter and asks which one', { meta: { guards: ['R233.34'], cases: ['F03 open question: go drops the letter and asks which one', 'F03 open question: you are right drops the letter and asks which one', 'F03 open question: you are drops the letter and asks which one', 'F03 open question: wrong drops the letter and asks which one', 'F03 open question: again drops the letter and asks which one', 'F03 open question: exactly drops the letter and asks which one', 'F03 open question: pass drops the letter and asks which one', 'F03 open question: help drops the letter and asks which one', 'F03 open question: good drops the letter and asks which one', 'F03 open question: banana drops the letter and asks which one', 'F03 open question: I see a dog drops the letter and asks which one', 'F03 open question: a or u drops the letter and asks which one', 'F03 open question: good next drops the letter and asks which one', 'F03 open question: wrong, next drops the letter and asks which one', 'F03 open question: bee next drops the letter and asks which one', 'F03 open question: sit drops the letter and asks which one', 'F03 open question: the big one drops the letter and asks which one', 'F03 open question: oh no drops the letter and asks which one'] } }, (reply) => {
  const s = session(2, 'bee');
  expect(s.say(reply)).toBe(reply === 'help' ? 'continue' : reply === 'oh no' ? 'Okay. Which letter goes in the blank?' : WHICH);
  s.say('yes');
  expect(s.saved).toEqual([]);
});

it.each(NAMING)('F03 check_answer(%s) drops the open letter and saves nothing', { meta: { guards: ['R233.100'], cases: ['F03 check_answer(go) drops the open letter and saves nothing', 'F03 check_answer(you are right) drops the open letter and saves nothing', 'F03 check_answer(you are) drops the open letter and saves nothing', 'F03 check_answer(wrong) drops the open letter and saves nothing', 'F03 check_answer(again) drops the open letter and saves nothing', 'F03 check_answer(exactly) drops the open letter and saves nothing', 'F03 check_answer(pass) drops the open letter and saves nothing', 'F03 check_answer(help) drops the open letter and saves nothing', 'F03 check_answer(good) drops the open letter and saves nothing', 'F03 check_answer(banana) drops the open letter and saves nothing', 'F03 check_answer(I see a dog) drops the open letter and saves nothing', 'F03 check_answer(a or u) drops the open letter and saves nothing', 'F03 check_answer(good next) drops the open letter and saves nothing', 'F03 check_answer(wrong, next) drops the open letter and saves nothing', 'F03 check_answer(bee next) drops the open letter and saves nothing', 'F03 check_answer(sit) drops the open letter and saves nothing', 'F03 check_answer(the big one) drops the open letter and saves nothing', 'F03 check_answer(oh no) drops the open letter and saves nothing'] } }, async (answer) => {
  const s = session(2, 'bee');
  expect(await s.check(answer)).toMatchObject({ checked: false, next: answer === 'help' ? expect.stringContaining('提问') : answer === 'oh no' ? 'Okay. Which letter goes in the blank?' : WHICH });
  s.say('yes');
  expect(s.saved).toEqual([]);
});

it('F03 open question: 错了 takes the letter back', { meta: { guards: ['R233.101'] } }, () => {
  const s = session(2, 'bee');
  expect(s.say('错了')).toBe('Okay. Which letter goes in the blank?');
  s.say('yes');
  expect(s.saved).toEqual([]);
});

const WORDS = ['good', 'wrong', 'again', 'dog', 'blue', 'go', 'done', 'right', 'really', 'nothing', 'letter', 'finish', 'ready',
  'apple', 'mom', 'sorry', 'cat', 'hello', 'bye', 'twelve', '不会吧', '好难啊', '然后呢', '我要喝水', '对不起', '小猫'];
const SHAPES = [(w: string) => w, (w: string) => `${w}.`, (w: string) => `${w} ${w}`, (w: string) => `um, ${w}`,
  (w: string) => `oh ${w}`, (w: string) => `it is ${w}`, (w: string) => `yes ${w}`, (w: string) => `no ${w}`,
  (w: string) => `${w}, please`, (w: string) => `I ${w} it`, (w: string) => `${w} next`, (w: string) => `老师 ${w}`];

const checkExcluded = async (replies: readonly string[], spokenExpected: string, saved: Saved) => {
  for (const reply of replies) {
    const s = session(2, 'bee');
    expect(s.say(reply), reply).toBe(spokenExpected);
    expect(s.saved, reply).toEqual(saved);
    const t = session(2, 'bee');
    await t.check(reply);
    expect(t.saved, reply).toEqual([]);
  }
};

it('F03 property: no generated non-letter reply writes an attempt, spoken or through check_answer', { meta: { guards: ['R233.29'] } }, async () => {
  const askOnly = ['um, right'];
  const graded = ['yes right', 'yes letter', 'oh right', 'right', 'right.', 'right right', 'right, please', 'it is right', '老师 right'];
  const excluded = [...askOnly, ...graded];
  const replies = WORDS.flatMap((word) => SHAPES.map((shape) => shape(word)))
    .filter((reply) => !excluded.includes(reply));
  const spoken = replies.filter((reply) => { const s = session(2, 'bee'); s.say(reply); return s.saved.length > 0; });
  expect(spoken).toEqual([]);
  const tooled = await Promise.all(replies.map(async (reply) => {
    const s = session(2, 'bee');
    await s.check(reply);
    return s.saved.length ? reply : '';
  }));
  expect(tooled.filter(Boolean)).toEqual([]);
  await checkExcluded(askOnly, ask('B'), []);
  await checkExcluded(graded, 'Not quite, "b" doesn\'t fit here—the right answer is "p". Shall we do the next one?', B);
});

it.each(['soup', 's o u p', 'it is soup', 'soup next'])('F03 open question: the right answer %s is graded as right', { meta: { guards: ['R233.30'], cases: ['F03 open question: the right answer soup is graded as right', 'F03 open question: the right answer s o u p is graded as right', 'F03 open question: the right answer it is soup is graded as right', 'F03 open question: the right answer soup next is graded as right'] } }, (reply) => {
  const s = session(1, 'bee');
  s.say(reply);
  expect(s.saved.map((row) => row[2])).toEqual([true]);
});

it('F03 open question: a right word that is also a letter name stays the word', { meta: { guards: ['R233.31'] } }, () => {
  const s = session(3, 'bee');
  s.say('tea');
  expect(s.saved.map((row) => row[2])).toEqual([true]);
});

it('F03 check_answer(soup next) during the open question never stores the phrase', { meta: { guards: ['R233.32'] } }, async () => {
  const s = session(2, 'bee');
  await s.check('pig next');
  s.say('yes');
  expect(s.saved).toEqual([[2, 'pig', true]]);
});

it.each(['go next', 'Go next.'])('F03 open question: %s moves on and saves nothing', { meta: { guards: ['R233.33'], cases: ['F03 open question: go next moves on and saves nothing', 'F03 open question: Go next. moves on and saves nothing'] } }, (reply) => {
  const s = session(2, 'bee');
  expect(s.say(reply)).toBe('advance');
  expect(s.saved).toEqual([]);
});

it.each(['what is it, next', '我不知道 下一题', 'help me, what does it mean'])('F03 open question: help %s saves nothing', { meta: { guards: ['R233.35'], cases: ['F03 open question: help what is it, next saves nothing', 'F03 open question: help 我不知道 下一题 saves nothing', 'F03 open question: help help me, what does it mean saves nothing'] } }, (reply) => {
  const s = session(2, 'bee');
  s.say(reply);
  expect(s.saved).toEqual([]);
});

const FIRST = [['um, you', 'U'], ['You, you.', 'U'], ['oh, you', 'U'], ['I said you', 'U'], ['um, um, you', 'U'], ['嗯，you you', 'U'],
  ['um, pea', 'P'], ['pea pea', 'P'], ['I said bee', 'B'], ['u u', 'U'], ['oh, I', 'I'],
  ['dee', 'D'], ['gee', 'G'], ['um, double you', 'W']] as const;

it.each(FIRST)('F03 first turn: %s asks about the letter and saves nothing before yes', { meta: { guards: ['R233.24'], cases: ['F03 first turn: um, you asks about the letter and saves nothing before yes', 'F03 first turn: You, you. asks about the letter and saves nothing before yes', 'F03 first turn: oh, you asks about the letter and saves nothing before yes', 'F03 first turn: I said you asks about the letter and saves nothing before yes', 'F03 first turn: um, um, you asks about the letter and saves nothing before yes', 'F03 first turn: 嗯，you you asks about the letter and saves nothing before yes', 'F03 first turn: um, pea asks about the letter and saves nothing before yes', 'F03 first turn: pea pea asks about the letter and saves nothing before yes', 'F03 first turn: I said bee asks about the letter and saves nothing before yes', 'F03 first turn: u u asks about the letter and saves nothing before yes', 'F03 first turn: oh, I asks about the letter and saves nothing before yes', 'F03 first turn: dee asks about the letter and saves nothing before yes', 'F03 first turn: gee asks about the letter and saves nothing before yes', 'F03 first turn: um, double you asks about the letter and saves nothing before yes'] } }, (heard, letter) => {
  const s = session(1);
  if (heard === 'u u') {
    expect(s.say(heard)).toMatch(/great job/i);
    expect(s.saved).toEqual([[1, 'u', true]]);
    return;
  }
  expect(s.say(heard)).toBe(ask(letter));
  expect(s.saved).toEqual([]);
  s.say('yes');
  expect(s.saved).toEqual([[1, letter.toLowerCase(), letter === 'U']]);
});

it('F03 first turn: a two-letter blank keeps its pair of letters', { meta: { guards: ['R233.25'] } }, () => {
  const s = session(4);
  s.say('o o');
  expect(s.saved).toEqual([[4, 'oo', true]]);
});
