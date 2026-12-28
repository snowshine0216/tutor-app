import { describe, expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';
import { relayToolAsk } from './letter-transcript';

// F03 independent review: one cleaning step, one framing list, one last gate, one predicate for a letter blank.
const BLANKS = [['c _ t', 'a'], ['_ i g', 'p'], ['h _ _ s e', 'ou'], ['a _ _ l e', 'pp'], ['s o _ p', 'u']] as const;
const sheet = (rows: ReadonlyArray<readonly [string, string]>): KeyedLesson => ({ id: 'cleaning', ...parseLesson(JSON.stringify({ subject: 'english',
  questions: rows.map(([sentence, answer]) => ({ kind: 'fill', sentence, answer, options: [], meaning: '补全单词', prompt: '缺哪个字母？' })) })) });
const lesson = sheet(BLANKS.map(([mask, key]) => [`Look and complete: ${mask}`, key] as const));

const session = (of: KeyedLesson, n: number, opener = '') => {
  const saved: Array<[string, boolean]> = [];
  const kit = readingKit(of, { judgeAnswers: true, focus: () => n, onAnswer: (_q, answer, v) => saved.push([answer, v.right]) });
  const say = (text: string) => {
    const turn = kit.resolveTurn(text, n);
    kit.noteAudioDone();
    return turn.kind === 'reply' ? turn.speak : turn.kind;
  };
  const check = async (answer: string) => {
    const out = await kit.run([{ callId: answer, name: 'check_answer', args: { n, answer } }]);
    relayToolAsk(kit, out, n);
    return out;
  };
  const reply = async (text: string) => { if (text.startsWith('T:')) await check(text.slice(2)); else say(text); };
  if (opener) say(opener);
  return { say, reply, saved };
};

const A_THEN_HESITATION = ['A um', 'A uh', 'A hmm', 'A er', 'I think A um', '我觉得 A um', 'A, uh.', 'T:A um'];

describe('F03 a hesitation never turns the letter A into an article', () => {
  it.each(A_THEN_HESITATION)('"%s" names A, so yes never saves the open B', { meta: { guards: ['R233.116'], cases: ['F03 a hesitation never turns the letter A into an article "A um" names A, so yes never saves the open B', 'F03 a hesitation never turns the letter A into an article "A uh" names A, so yes never saves the open B', 'F03 a hesitation never turns the letter A into an article "A hmm" names A, so yes never saves the open B', 'F03 a hesitation never turns the letter A into an article "A er" names A, so yes never saves the open B', 'F03 a hesitation never turns the letter A into an article "I think A um" names A, so yes never saves the open B', 'F03 a hesitation never turns the letter A into an article "我觉得 A um" names A, so yes never saves the open B', 'F03 a hesitation never turns the letter A into an article "A, uh." names A, so yes never saves the open B', 'F03 a hesitation never turns the letter A into an article "T:A um" names A, so yes never saves the open B'] } }, async (text) => {
    for (const n of [1, 2]) {
      const s = session(lesson, n, 'bee');
      await s.reply(text);
      s.say('yes');
      expect(s.saved.filter(([answer]) => answer.toLowerCase() !== 'a')).toEqual([]);
    }
  });
});

const TOO_MANY = [[3, '好的，O U O U'], [3, '不是，是 O U，O U'], [3, 'O U，对，O U'], [4, '我说 P P P'], [4, '对，P P P P']] as const;

describe('F03 joined letters are graded wrong only when they are as many as the blank takes', () => {
  it.each(TOO_MANY)('question %i, "%s" marks repeated right pairs right and asks which letters for odd counts', { meta: { guards: ['R233.117'], cases: ['F03 joined letters are graded wrong only when they are as many as the blank takes question 3, "好的，O U O U" marks repeated right pairs right and asks which letters for odd counts', 'F03 joined letters are graded wrong only when they are as many as the blank takes question 3, "不是，是 O U，O U" marks repeated right pairs right and asks which letters for odd counts', 'F03 joined letters are graded wrong only when they are as many as the blank takes question 3, "O U，对，O U" marks repeated right pairs right and asks which letters for odd counts', 'F03 joined letters are graded wrong only when they are as many as the blank takes question 4, "我说 P P P" marks repeated right pairs right and asks which letters for odd counts', 'F03 joined letters are graded wrong only when they are as many as the blank takes question 4, "对，P P P P" marks repeated right pairs right and asks which letters for odd counts'] } }, (n, text) => {
    const s = session(lesson, n, 'bee bee');
    const isPP = text !== '我说 P P P';
    if (isPP) {
      expect(s.say(text)).toMatch(/great job/i);
      expect(s.saved).toEqual([[n === 3 ? 'ou' : 'pp', true]]);
      return;
    }
    expect(s.say(text)).toBe('Tell me like this: the first blank is Z. What is the first missing letter?');
    s.say('yes');
    expect(s.saved).toEqual([]);
  });

  it('a spelled word with a letter dropped is not saved as letters', { meta: { guards: ['R233.118'] } }, () => {
    const s = session(lesson, 4);
    s.say('a p l e');
    s.say('yes');
    expect(s.saved).toEqual([]);
  });
});

describe('F03 the checker and the letter code strip the same framing words', () => {
  it.each(['the answer is U U', 'is it U, U?', 'U, U, right?', 'a letter U U'])('first turn "%s" marks repeated right U U right and never saves a mistake', { meta: { guards: ['R233.119'], cases: ['F03 the checker and the letter code strip the same framing words first turn "the answer is U U" marks repeated right U U right and never saves a mistake', 'F03 the checker and the letter code strip the same framing words first turn "is it U, U?" marks repeated right U U right and never saves a mistake', 'F03 the checker and the letter code strip the same framing words first turn "U, U, right?" marks repeated right U U right and never saves a mistake', 'F03 the checker and the letter code strip the same framing words first turn "a letter U U" marks repeated right U U right and never saves a mistake'] } }, async (text) => {
    for (const reply of [text, `T:${text}`]) {
      const s = session(lesson, 5);
      await s.reply(reply);
      expect(s.saved).toEqual([[ 'u', true ]]);
      expect(s.saved.filter(([, right]) => !right)).toEqual([]);
    }
  });
});

const BESIDE = ['um, I', 'I um', 'a uh', 'um a', 'I, um.'] as const;
const NO_YES = ['嗯，呃', '呃，嗯。', '嗯，um', '嗯，呃……', 'okay, um', '好，呃', 'um 嗯',
  '嗯，啊', '嗯，额', '嗯，哦', '嗯 啊', '嗯。啊！', '嗯，啊啊'];

describe('F03 a wrong letter beside a hesitation is asked about, never graded at once', () => {
  it.each(BESIDE.flatMap((t) => [t, `T:${t}`]))('"%s" first turn and with B open', { meta: { guards: ['R233.120'], cases: ['F03 a wrong letter beside a hesitation is asked about, never graded at once "um, I" first turn and with B open', 'F03 a wrong letter beside a hesitation is asked about, never graded at once "T:um, I" first turn and with B open', 'F03 a wrong letter beside a hesitation is asked about, never graded at once "I um" first turn and with B open', 'F03 a wrong letter beside a hesitation is asked about, never graded at once "T:I um" first turn and with B open', 'F03 a wrong letter beside a hesitation is asked about, never graded at once "a uh" first turn and with B open', 'F03 a wrong letter beside a hesitation is asked about, never graded at once "T:a uh" first turn and with B open', 'F03 a wrong letter beside a hesitation is asked about, never graded at once "um a" first turn and with B open', 'F03 a wrong letter beside a hesitation is asked about, never graded at once "T:um a" first turn and with B open', 'F03 a wrong letter beside a hesitation is asked about, never graded at once "I, um." first turn and with B open', 'F03 a wrong letter beside a hesitation is asked about, never graded at once "T:I, um." first turn and with B open'] } }, async (text) => {
    const letter = /a/i.test(text.slice(text.indexOf(':') + 1)) ? 'A' : 'I';
    for (const opener of ['', 'bee']) {
      const s = session(lesson, 5, opener);
      await s.reply(text);
      expect(s.saved).toEqual([]);
      s.say('yes');
      expect(s.saved).toEqual([[letter.toLowerCase(), false]]);
    }
  });

  it('asks about the letter I with a question open', { meta: { guards: ['R233.121'] } }, () => {
    expect(session(lesson, 2, 'bee').say('I, um')).toBe('The blank is the letter "I". Right?');
  });
});

describe('F03 a hesitation is never a yes', () => {
  it.each(NO_YES)('"%s" asks the same question again', { meta: { guards: ['R233.122'], cases: ['F03 a hesitation is never a yes "嗯，呃" asks the same question again', 'F03 a hesitation is never a yes "呃，嗯。" asks the same question again', 'F03 a hesitation is never a yes "嗯，um" asks the same question again', 'F03 a hesitation is never a yes "嗯，呃……" asks the same question again', 'F03 a hesitation is never a yes "okay, um" asks the same question again', 'F03 a hesitation is never a yes "好，呃" asks the same question again', 'F03 a hesitation is never a yes "um 嗯" asks the same question again', 'F03 a hesitation is never a yes "嗯，啊" asks the same question again', 'F03 a hesitation is never a yes "嗯，额" asks the same question again', 'F03 a hesitation is never a yes "嗯，哦" asks the same question again', 'F03 a hesitation is never a yes "嗯 啊" asks the same question again', 'F03 a hesitation is never a yes "嗯。啊！" asks the same question again', 'F03 a hesitation is never a yes "嗯，啊啊" asks the same question again'] } }, (text) => {
    const s = session(lesson, 2, 'bee');
    const unclear = ['嗯，啊', '嗯，哦', '嗯 啊', '嗯。啊！', '嗯，啊啊'].includes(text);
    expect(s.say(text)).toBe(unclear ? 'Tell me like this: the blank is Z. Which letter goes in the blank?' : 'The blank is the letter "B". Right?');
    expect(s.saved).toEqual([]);
  });

  it.each(['嗯', '好的，老师', '嗯啊', '对啊', '对，啊', '好啊', '好，啊', '是啊', 'B 啊'])('"%s" confirms unless it names B without a yes word', { meta: { guards: ['R233.123'], cases: ['F03 a hesitation is never a yes "嗯" confirms unless it names B without a yes word', 'F03 a hesitation is never a yes "好的，老师" confirms unless it names B without a yes word', 'F03 a hesitation is never a yes "嗯啊" confirms unless it names B without a yes word', 'F03 a hesitation is never a yes "对啊" confirms unless it names B without a yes word', 'F03 a hesitation is never a yes "对，啊" confirms unless it names B without a yes word', 'F03 a hesitation is never a yes "好啊" confirms unless it names B without a yes word', 'F03 a hesitation is never a yes "好，啊" confirms unless it names B without a yes word', 'F03 a hesitation is never a yes "是啊" confirms unless it names B without a yes word', 'F03 a hesitation is never a yes "B 啊" confirms unless it names B without a yes word'] } }, (text) => {
    const s = session(lesson, 2, 'bee');
    s.say(text);
    if (text === 'B 啊') { expect(s.saved).toEqual([]); return; }
    expect(s.saved).toEqual([['b', false]]);
  });

  it.each(['um, soup', 'um, u', 'u um'])('"%s" stays right at once', { meta: { guards: ['R233.124'], cases: ['F03 a hesitation is never a yes "um, soup" stays right at once', 'F03 a hesitation is never a yes "um, u" stays right at once', 'F03 a hesitation is never a yes "u um" stays right at once'] } }, (text) => {
    const s = session(lesson, 5, 'bee');
    s.say(text);
    expect(s.saved.map(([, right]) => right)).toEqual([true]);
  });
});

describe('F03 a letter right after 不是 is never asked about or recorded', () => {
  it.each(['不对 no 不是 U', 'uh，不对。不是 o', '不是，不是 A。呃.', '不是 不是 P'].flatMap((t) => [t, `T:${t}`]))('"%s" then yes saves nothing', { meta: { guards: ['R233.125'], cases: ['F03 a letter right after 不是 is never asked about or recorded "不对 no 不是 U" then yes saves nothing', 'F03 a letter right after 不是 is never asked about or recorded "T:不对 no 不是 U" then yes saves nothing', 'F03 a letter right after 不是 is never asked about or recorded "uh，不对。不是 o" then yes saves nothing', 'F03 a letter right after 不是 is never asked about or recorded "T:uh，不对。不是 o" then yes saves nothing', 'F03 a letter right after 不是 is never asked about or recorded "不是，不是 A。呃." then yes saves nothing', 'F03 a letter right after 不是 is never asked about or recorded "T:不是，不是 A。呃." then yes saves nothing', 'F03 a letter right after 不是 is never asked about or recorded "不是 不是 P" then yes saves nothing', 'F03 a letter right after 不是 is never asked about or recorded "T:不是 不是 P" then yes saves nothing'] } }, async (text) => {
    const s = session(lesson, 5, /o/.test(text) ? 'you' : 'pea');
    const denied = /不是 ([a-z])/i.exec(text)![1]!.toLowerCase();
    await s.reply(text);
    s.say('yes');
    expect(s.saved.map(([answer]) => answer.toLowerCase())).not.toContain(denied);
  });

  it('"不是，是 O" still corrects to O', { meta: { guards: ['R233.126'] } }, () => {
    const s = session(lesson, 5, 'pea');
    s.say('不是，是 O');
    s.say('yes');
    expect(s.saved).toEqual([['o', false]]);
  });
});

describe('F03 a right reply before navigation is not lost by taking its hesitation out', () => {
  it.each(['soup。oh 呃 next。', 'T:soup。oh 呃 next。'])('"%s" with a letter open is graded right', { meta: { guards: ['R233.127'], cases: ['F03 a right reply before navigation is not lost by taking its hesitation out "soup。oh 呃 next。" with a letter open is graded right', 'F03 a right reply before navigation is not lost by taking its hesitation out "T:soup。oh 呃 next。" with a letter open is graded right'] } }, async (text) => {
    const s = session(lesson, 5, 'oh');
    await s.reply(text);
    expect(s.saved.map(([, right]) => right)).toEqual([true]);
  });
});

describe('F03 framing with no answer in it is never her mistake', () => {
  it.each(['a letter.', 'A letter?', 'a letter！'])('check_answer "%s" saves nothing', { meta: { guards: ['R233.128'], cases: ['F03 framing with no answer in it is never her mistake check_answer "a letter." saves nothing', 'F03 framing with no answer in it is never her mistake check_answer "A letter?" saves nothing', 'F03 framing with no answer in it is never her mistake check_answer "a letter！" saves nothing'] } }, async (text) => {
    const s = session(lesson, 2);
    await s.reply(`T:${text}`);
    s.say('yes');
    expect(s.saved).toEqual([]);
  });

  it.each(['oh okay', 'T:oh okay'])('"%s" with O asked about confirms when spoken and saves nothing via check_answer', { meta: { guards: ['R233.129'], cases: ['F03 framing with no answer in it is never her mistake "oh okay" with O asked about confirms when spoken and saves nothing via check_answer', 'F03 framing with no answer in it is never her mistake "T:oh okay" with O asked about confirms when spoken and saves nothing via check_answer'] } }, async (text) => {
    const s = session(lesson, 5, 'oh');
    await s.reply(text);
    if (!text.startsWith('T:')) { expect(s.saved).toEqual([['o', false]]); return; }
    expect(s.saved).toEqual([]);
  });
});

describe('F03 check_answer reads a right answer before navigation as speech does', () => {
  it.each(['T:U next', 'T:U, next one', 'T:soup 下一题', 'U next'])('"%s" is right and drops the open B', { meta: { guards: ['R233.130'], cases: ['F03 check_answer reads a right answer before navigation as speech does "T:U next" is right and drops the open B', 'F03 check_answer reads a right answer before navigation as speech does "T:U, next one" is right and drops the open B', 'F03 check_answer reads a right answer before navigation as speech does "T:soup 下一题" is right and drops the open B', 'F03 check_answer reads a right answer before navigation as speech does "U next" is right and drops the open B'] } }, async (text) => {
    const s = session(lesson, 5, 'bee');
    await s.reply(text);
    s.say('yes');
    expect(s.saved.map(([, right]) => right)).toEqual([true]);
  });
});

// What main does with these sentences, printed with I and a around the blank.
const SENTENCES = sheet([['I ____ a girl.', 'am'], ['I ____ a bird.', 'see'], ['I ____ a cat.', 'have']]);
const AS_MAIN = [[1, 'I am', 'I am'], [2, 'I see', 'I see'], [3, 'you', 'you'], [1, 'are', 'are']] as const;

describe('F03 a sentence with I and a around the blank is not a letter blank', () => {
  it.each(AS_MAIN)('question %i, "%s" then yes does what main does', { meta: { guards: ['R233.131'], cases: ['F03 a sentence with I and a around the blank is not a letter blank question 1, "I am" then yes does what main does', 'F03 a sentence with I and a around the blank is not a letter blank question 2, "I see" then yes does what main does', 'F03 a sentence with I and a around the blank is not a letter blank question 3, "you" then yes does what main does', 'F03 a sentence with I and a around the blank is not a letter blank question 1, "are" then yes does what main does'] } }, (n, text, stored) => {
    const s = session(SENTENCES, n);
    expect(s.say(text)).toBe(`Did you say "${text}"? Please tell me your answer clearly.`);
    s.say('yes');
    expect(s.saved).toEqual([[stored, false]]);
  });

  it.each(['____ I a girl?', '____ I a good girl?', 'I ____ a 7-year-old girl.', 'I ____ a.', 'I____ a girl.'])(
    '"%s" behaves as main', { meta: { guards: ['R233.132'], cases: ['F03 a sentence with I and a around the blank is not a letter blank "____ I a girl?" behaves as main', 'F03 a sentence with I and a around the blank is not a letter blank "____ I a good girl?" behaves as main', 'F03 a sentence with I and a around the blank is not a letter blank "I ____ a 7-year-old girl." behaves as main', 'F03 a sentence with I and a around the blank is not a letter blank "I ____ a." behaves as main', 'F03 a sentence with I and a around the blank is not a letter blank "I____ a girl." behaves as main'] } }, (sentence) => {
      expect(session(sheet([[sentence, 'am']]), 1).say('you')).toBe('Did you say "you"? Please tell me your answer clearly.');
    });

  // The classifier leaves a spaced "_ a" or "a _" unresolved, so those never reach a letter rule.
  it.each([['_a', 'c', 'bee', 'B'], ['Write the missing letter. a_', 'n', 'bee', 'B'], ['a _ a', 'n', 'bee', 'B']])(
    '"%s" is a letter blank', { meta: { guards: ['R233.133'], cases: ['F03 a sentence with I and a around the blank is not a letter blank "_a" is a letter blank', 'F03 a sentence with I and a around the blank is not a letter blank "Write the missing letter. a_" is a letter blank', 'F03 a sentence with I and a around the blank is not a letter blank "a _ a" is a letter blank'] } }, (sentence, key, heard, letter) => {
      expect(session(sheet([[sentence, key]]), 1).say(heard)).toBe(`The blank is the letter "${letter}". Right?`);
    });

  it.each([['a _ t', 'n', 'en', 'N'], ['I _ e', 'c', 'bee', 'B'], ['_e', 'b', 'pea', 'P'], ['_t', 'i', 'bee', 'B']])(
    '%s is still a letter blank', { meta: { guards: ['R233.134'], cases: ['F03 a sentence with I and a around the blank is not a letter blank a _ t is still a letter blank', 'F03 a sentence with I and a around the blank is not a letter blank I _ e is still a letter blank', 'F03 a sentence with I and a around the blank is not a letter blank _e is still a letter blank', 'F03 a sentence with I and a around the blank is not a letter blank _t is still a letter blank'] } }, (mask, key, heard, letter) => {
      expect(session(sheet([[`Look: ${mask}`, key]]), 1).say(heard)).toBe(`The blank is the letter "${letter}". Right?`);
    });
});
