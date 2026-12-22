import { describe, expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';

// F03 independent review: one cleaning step, one framing list, one last gate, one predicate for a letter blank.
const BLANKS = [['c _ t', 'a'], ['_ i g', 'p'], ['h _ _ s e', 'ou'], ['a _ _ l e', 'pp'], ['s o _ p', 'u']] as const;
const sheet = (rows: ReadonlyArray<readonly [string, string]>): KeyedLesson => ({ id: 'cleaning', ...parseLesson(JSON.stringify({ subject: 'english',
  questions: rows.map(([sentence, answer]) => ({ kind: 'fill', sentence, answer, options: [], meaning: '补全单词', prompt: '缺哪个字母？' })) })) });
const lesson = sheet(BLANKS.map(([mask, key]) => [`Look and complete: ${mask}`, key] as const));

const session = (of: KeyedLesson, n: number, opener = '') => {
  const saved: Array<[string, boolean]> = [];
  const kit = readingKit(of, { focus: () => n, onAnswer: (_q, answer, v) => saved.push([answer, v.right]) });
  const say = (text: string) => {
    const turn = kit.resolveTurn(text, n);
    kit.noteAudioDone();
    return turn.kind === 'reply' ? turn.speak : turn.kind;
  };
  const check = (answer: string) => kit.run([{ callId: answer, name: 'check_answer', args: { n, answer } }]);
  const reply = async (text: string) => { if (text.startsWith('T:')) await check(text.slice(2)); else say(text); };
  if (opener) say(opener);
  return { say, reply, saved };
};

const A_THEN_HESITATION = ['A um', 'A uh', 'A hmm', 'A er', 'I think A um', '我觉得 A um', 'A, uh.', 'T:A um'];

describe('F03 a hesitation never turns the letter A into an article', () => {
  it.each(A_THEN_HESITATION)('"%s" names A, so yes never saves the open B', async (text) => {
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
  it.each(TOO_MANY)('question %i, "%s" saves nothing and asks which letters', (n, text) => {
    const s = session(lesson, n, 'bee bee');
    expect(s.say(text)).toBe('Which letters are missing? Just tell me the letters.');
    s.say('yes');
    expect(s.saved).toEqual([]);
  });

  it('a spelled word with a letter dropped is not saved as letters', () => {
    const s = session(lesson, 4);
    s.say('a p l e');
    s.say('yes');
    expect(s.saved).toEqual([]);
  });
});

describe('F03 the checker and the letter code strip the same framing words', () => {
  it.each(['the answer is U U', 'is it U, U?', 'U, U, right?', 'a letter U U'])('first turn "%s" never saves UU', async (text) => {
    for (const reply of [text, `T:${text}`]) {
      const s = session(lesson, 5);
      await s.reply(reply);
      expect(s.saved).toEqual([]);
      s.say('yes');
      expect(s.saved.filter(([, right]) => !right)).toEqual([]);
    }
  });
});

const BESIDE = ['um, I', 'I um', 'a uh', 'um a', 'I, um.'] as const;
const NO_YES = ['嗯，呃', '呃，嗯。', '嗯，um', '嗯，呃……', 'okay, um', '好，呃', 'um 嗯',
  '嗯，啊', '嗯，额', '嗯，哦', '嗯 啊', '嗯。啊！', '嗯，啊啊'];

describe('F03 a wrong letter beside a hesitation is asked about, never graded at once', () => {
  it.each(BESIDE.flatMap((t) => [t, `T:${t}`]))('"%s" first turn and with B open', async (text) => {
    const letter = /a/i.test(text.slice(text.indexOf(':') + 1)) ? 'A' : 'I';
    for (const opener of ['', 'bee']) {
      const s = session(lesson, 5, opener);
      await s.reply(text);
      expect(s.saved).toEqual([]);
      s.say('yes');
      expect(s.saved).toEqual([[letter.toLowerCase(), false]]);
    }
  });

  it('asks "Do you mean the letter I?" with a question open', () => {
    expect(session(lesson, 2, 'bee').say('I, um')).toBe('Do you mean the letter "I"?');
  });
});

describe('F03 a hesitation is never a yes', () => {
  it.each(NO_YES)('"%s" asks the same question again', (text) => {
    const s = session(lesson, 2, 'bee');
    expect(s.say(text)).toBe('Do you mean the letter "B"?');
    expect(s.saved).toEqual([]);
  });

  it.each(['嗯', '好的，老师', '嗯啊', '对啊', '对，啊', '好啊', '好，啊', '是啊', 'B 啊'])('"%s" is still a yes', (text) => {
    const s = session(lesson, 2, 'bee');
    s.say(text);
    expect(s.saved).toEqual([['b', false]]);
  });

  it.each(['um, soup', 'um, u', 'u um'])('"%s" stays right at once', (text) => {
    const s = session(lesson, 5, 'bee');
    s.say(text);
    expect(s.saved.map(([, right]) => right)).toEqual([true]);
  });
});

describe('F03 a letter right after 不是 is never asked about or recorded', () => {
  it.each(['不对 no 不是 U', 'uh，不对。不是 o', '不是，不是 A。呃.', '不是 不是 P'].flatMap((t) => [t, `T:${t}`]))('"%s" then yes saves nothing', async (text) => {
    const s = session(lesson, 5, /o/.test(text) ? 'you' : 'pea');
    const denied = /不是 ([a-z])/i.exec(text)![1]!.toLowerCase();
    await s.reply(text);
    s.say('yes');
    expect(s.saved.map(([answer]) => answer.toLowerCase())).not.toContain(denied);
  });

  it('"不是，是 O" still corrects to O', () => {
    const s = session(lesson, 5, 'pea');
    s.say('不是，是 O');
    s.say('yes');
    expect(s.saved).toEqual([['o', false]]);
  });
});

describe('F03 a right reply before navigation is not lost by taking its hesitation out', () => {
  it.each(['soup。oh 呃 next。', 'T:soup。oh 呃 next。'])('"%s" with a letter open is graded right', async (text) => {
    const s = session(lesson, 5, 'oh');
    await s.reply(text);
    expect(s.saved.map(([, right]) => right)).toEqual([true]);
  });
});

describe('F03 framing with no answer in it is never her mistake', () => {
  it.each(['a letter.', 'A letter?', 'a letter！'])('check_answer "%s" saves nothing', async (text) => {
    const s = session(lesson, 2);
    await s.reply(`T:${text}`);
    s.say('yes');
    expect(s.saved).toEqual([]);
  });

  it.each(['oh okay', 'T:oh okay'])('"%s" with O asked about does not record it at once', async (text) => {
    const s = session(lesson, 5, 'oh');
    await s.reply(text);
    expect(s.saved).toEqual([]);
  });
});

describe('F03 check_answer reads a right answer before navigation as speech does', () => {
  it.each(['T:U next', 'T:U, next one', 'T:soup 下一题', 'U next'])('"%s" is right and drops the open B', async (text) => {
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
  it.each(AS_MAIN)('question %i, "%s" then yes does what main does', (n, text, stored) => {
    const s = session(SENTENCES, n);
    expect(s.say(text)).toBe(`Did you say "${text}"? Please tell me your answer clearly.`);
    s.say('yes');
    expect(s.saved).toEqual([[stored, false]]);
  });

  it.each(['____ I a girl?', '____ I a good girl?', 'I ____ a 7-year-old girl.', 'I ____ a.', 'I____ a girl.'])(
    '"%s" behaves as main', (sentence) => {
      expect(session(sheet([[sentence, 'am']]), 1).say('you')).toBe('Did you say "you"? Please tell me your answer clearly.');
    });

  // The classifier leaves a spaced "_ a" or "a _" unresolved, so those never reach a letter rule.
  it.each([['_a', 'c', 'bee', 'B'], ['Write the missing letter. a_', 'n', 'bee', 'B'], ['a _ a', 'n', 'bee', 'B']])(
    '"%s" is a letter blank', (sentence, key, heard, letter) => {
      expect(session(sheet([[sentence, key]]), 1).say(heard)).toBe(`Do you mean the letter "${letter}"?`);
    });

  it.each([['a _ t', 'n', 'en', 'N'], ['I _ e', 'c', 'bee', 'B'], ['_e', 'b', 'pea', 'P'], ['_t', 'i', 'bee', 'B']])(
    '%s is still a letter blank', (mask, key, heard, letter) => {
      expect(session(sheet([[`Look: ${mask}`, key]]), 1).say(heard)).toBe(`Do you mean the letter "${letter}"?`);
    });
});
