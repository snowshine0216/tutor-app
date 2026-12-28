import { describe, expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';

// F03 last review: each of these saved a letter she did not say.
const lesson: KeyedLesson = { id: 'defects', ...parseLesson(JSON.stringify({ subject: 'english', questions:
  ([['d _ g', 'o', 'dog'], ['b _ _ k', 'oo', 'book'], ['c _ t', 'a', 'cat']] as const).map(([mask, key, word]) =>
    ({ kind: 'fill', sentence: `Write the missing letters. ${mask}`, answer: key, accepted: [word], options: [], meaning: '补全单词', prompt: '缺哪个字母？' })) })) };

const WHICH = 'Tell me like this: the blank is Z. Which letter goes in the blank?';
const WHICH_TWO = 'Tell me like this: the first blank is Z. What is the first missing letter?';
const ASK_B = 'The blank is the letter "B". Right?';

const session = (n: number, opener: string) => {
  const saved: Array<[string, boolean]> = [];
  const kit = readingKit(lesson, { judgeAnswers: true, focus: () => n, onAnswer: (_q, answer, v) => saved.push([answer, v.right]) });
  const say = (text: string) => {
    const turn = kit.resolveTurn(text, n);
    kit.noteAudioDone();
    return turn.kind === 'reply' ? turn.speak : turn.kind;
  };
  const check = (answer: string) => kit.run([{ callId: answer, name: 'check_answer', args: { n, answer } }]);
  say(opener);
  return { say, check, saved };
};

describe('F03 a lone "oh" is the letter O', () => {
  it.each(['缺 oh', '我们老师说 oh。', '圆圆的那个 oh', 'oh？', '是 oh 吗？'])('%s drops the open B, so yes saves nothing', { meta: { guards: ['R233.109'], cases: ['F03 a lone "oh" is the letter O 缺 oh drops the open B, so yes saves nothing', 'F03 a lone "oh" is the letter O 我们老师说 oh。 drops the open B, so yes saves nothing', 'F03 a lone "oh" is the letter O 圆圆的那个 oh drops the open B, so yes saves nothing', 'F03 a lone "oh" is the letter O oh？ drops the open B, so yes saves nothing', 'F03 a lone "oh" is the letter O 是 oh 吗？ drops the open B, so yes saves nothing'] } }, (reply) => {
    const s = session(1, 'bee');
    if (reply === '缺 oh') {
      expect(s.say(reply)).toBe('The blank is the letter "O". Right?');
      expect(s.saved).toEqual([]);
      return;
    }
    expect(s.say(reply)).toBe(WHICH);
    s.say('yes');
    expect(s.saved).toEqual([]);
  });

  it.each(['两个 oh。', '都是 oh'])('%s drops the open B, B, so yes saves nothing', { meta: { guards: ['R233.110'], cases: ['F03 a lone "oh" is the letter O 两个 oh。 drops the open B, B, so yes saves nothing', 'F03 a lone "oh" is the letter O 都是 oh drops the open B, B, so yes saves nothing'] } }, (reply) => {
    const s = session(2, 'bee bee');
    expect(s.say(reply)).toBe(WHICH_TWO);
    s.say('yes');
    expect(s.saved).toEqual([]);
  });
});

const YES_WORDS = ['yes', 'yeah', 'yea', 'yep', 'yup', 'ya', 'ok', 'okay', 'sure'];
// "the right" stays the word, for the blank whose word it is.
const AFTER_A = [...YES_WORDS, 'right', 'correct', 'please', 'thanks'].flatMap((w) => [`A ${w}`, `yes, A ${w}`, `A, ${w}.`]);
const AFTER_ARTICLE = [...AFTER_A, ...YES_WORDS.map((w) => `the ${w}`)];

describe('F03 an article never comes off before a yes-word', () => {
  // "A yes" and "A yeah" lose the tail, not the letter: they name A.
  it.each(AFTER_ARTICLE)('"%s" never saves the open B', { meta: { guards: ['R233.111'], cases: ['F03 an article never comes off before a yes-word "A yes" never saves the open B', 'F03 an article never comes off before a yes-word "yes, A yes" never saves the open B', 'F03 an article never comes off before a yes-word "A, yes." never saves the open B', 'F03 an article never comes off before a yes-word "A yeah" never saves the open B', 'F03 an article never comes off before a yes-word "yes, A yeah" never saves the open B', 'F03 an article never comes off before a yes-word "A, yeah." never saves the open B', 'F03 an article never comes off before a yes-word "A yea" never saves the open B', 'F03 an article never comes off before a yes-word "yes, A yea" never saves the open B', 'F03 an article never comes off before a yes-word "A, yea." never saves the open B', 'F03 an article never comes off before a yes-word "A yep" never saves the open B', 'F03 an article never comes off before a yes-word "yes, A yep" never saves the open B', 'F03 an article never comes off before a yes-word "A, yep." never saves the open B', 'F03 an article never comes off before a yes-word "A yup" never saves the open B', 'F03 an article never comes off before a yes-word "yes, A yup" never saves the open B', 'F03 an article never comes off before a yes-word "A, yup." never saves the open B', 'F03 an article never comes off before a yes-word "A ya" never saves the open B', 'F03 an article never comes off before a yes-word "yes, A ya" never saves the open B', 'F03 an article never comes off before a yes-word "A, ya." never saves the open B', 'F03 an article never comes off before a yes-word "A ok" never saves the open B', 'F03 an article never comes off before a yes-word "yes, A ok" never saves the open B', 'F03 an article never comes off before a yes-word "A, ok." never saves the open B', 'F03 an article never comes off before a yes-word "A okay" never saves the open B', 'F03 an article never comes off before a yes-word "yes, A okay" never saves the open B', 'F03 an article never comes off before a yes-word "A, okay." never saves the open B', 'F03 an article never comes off before a yes-word "A sure" never saves the open B', 'F03 an article never comes off before a yes-word "yes, A sure" never saves the open B', 'F03 an article never comes off before a yes-word "A, sure." never saves the open B', 'F03 an article never comes off before a yes-word "A right" never saves the open B', 'F03 an article never comes off before a yes-word "yes, A right" never saves the open B', 'F03 an article never comes off before a yes-word "A, right." never saves the open B', 'F03 an article never comes off before a yes-word "A correct" never saves the open B', 'F03 an article never comes off before a yes-word "yes, A correct" never saves the open B', 'F03 an article never comes off before a yes-word "A, correct." never saves the open B', 'F03 an article never comes off before a yes-word "A please" never saves the open B', 'F03 an article never comes off before a yes-word "yes, A please" never saves the open B', 'F03 an article never comes off before a yes-word "A, please." never saves the open B', 'F03 an article never comes off before a yes-word "A thanks" never saves the open B', 'F03 an article never comes off before a yes-word "yes, A thanks" never saves the open B', 'F03 an article never comes off before a yes-word "A, thanks." never saves the open B', 'F03 an article never comes off before a yes-word "the yes" never saves the open B', 'F03 an article never comes off before a yes-word "the yeah" never saves the open B', 'F03 an article never comes off before a yes-word "the yea" never saves the open B', 'F03 an article never comes off before a yes-word "the yep" never saves the open B', 'F03 an article never comes off before a yes-word "the yup" never saves the open B', 'F03 an article never comes off before a yes-word "the ya" never saves the open B', 'F03 an article never comes off before a yes-word "the ok" never saves the open B', 'F03 an article never comes off before a yes-word "the okay" never saves the open B', 'F03 an article never comes off before a yes-word "the sure" never saves the open B'] } }, async (reply) => {
    for (const tool of [false, true]) {
      const s = session(1, 'bee');
      if (tool) await s.check(reply);
      else s.say(reply);
      s.say('yes');
      expect(s.saved.filter(([answer]) => answer === 'b')).toEqual([]);
    }
  });
});

describe('F03 a question through check_answer closes the open letter', () => {
  it.each(['会不会是 P', 'how about P', '怎么写 P', 'what is P'])('check_answer("%s") then yes saves nothing', { meta: { guards: ['R233.112'], cases: ['F03 a question through check_answer closes the open letter check_answer("会不会是 P") then yes saves nothing', 'F03 a question through check_answer closes the open letter check_answer("how about P") then yes saves nothing', 'F03 a question through check_answer closes the open letter check_answer("怎么写 P") then yes saves nothing', 'F03 a question through check_answer closes the open letter check_answer("what is P") then yes saves nothing'] } }, async (reply) => {
    const s = session(1, 'bee');
    await s.check(reply);
    s.say('yes');
    expect(s.saved).toEqual([]);
  });
});

describe('F03 a tag question is not agreement', () => {
  it.each(['对吧', '是吧', '好吧', 'B 对吧', 'B 是吧', 'B 对吧。'])('%s asks again and saves nothing at once', { meta: { guards: ['R233.113'], cases: ['F03 a tag question is not agreement 对吧 asks again and saves nothing at once', 'F03 a tag question is not agreement 是吧 asks again and saves nothing at once', 'F03 a tag question is not agreement 好吧 asks again and saves nothing at once', 'F03 a tag question is not agreement B 对吧 asks again and saves nothing at once', 'F03 a tag question is not agreement B 是吧 asks again and saves nothing at once', 'F03 a tag question is not agreement B 对吧。 asks again and saves nothing at once'] } }, async (reply) => {
    const spoken = session(1, 'bee');
    expect(spoken.say(reply)).toBe(ASK_B);
    const tool = session(1, 'bee');
    await tool.check(reply);
    expect([...spoken.saved, ...tool.saved]).toEqual([]);
  });

  it.each(['B 吧', '应该是 B 吧', '对，B 吧'])('%s confirms only with a yes word and re-asks otherwise', { meta: { guards: ['R233.114'], cases: ['F03 a tag question is not agreement B 吧 confirms only with a yes word and re-asks otherwise', 'F03 a tag question is not agreement 应该是 B 吧 confirms only with a yes word and re-asks otherwise', 'F03 a tag question is not agreement 对，B 吧 confirms only with a yes word and re-asks otherwise'] } }, (reply) => {
    const s = session(1, 'bee');
    s.say(reply);
    expect(s.saved).toEqual([]);
  });
});

it('F03 a report of what someone said asks which letter and saves nothing', { meta: { guards: ['R233.115'] } }, () => {
  const s = session(1, '');
  expect(s.say('妈妈说 the letter you。')).toBe(WHICH);
  s.say('yes');
  expect(s.saved).toEqual([]);
});
