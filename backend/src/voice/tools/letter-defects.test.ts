import { describe, expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';

// F03 last review: each of these saved a letter she did not say.
const lesson: KeyedLesson = { id: 'defects', ...parseLesson(JSON.stringify({ subject: 'english', questions:
  ([['d _ g', 'o', 'dog'], ['b _ _ k', 'oo', 'book'], ['c _ t', 'a', 'cat']] as const).map(([mask, key, word]) =>
    ({ kind: 'fill', sentence: `Write the missing letters. ${mask}`, answer: key, accepted: [word], options: [], meaning: '补全单词', prompt: '缺哪个字母？' })) })) };

const WHICH = 'Which letter is missing? Just tell me the letter.';
const WHICH_TWO = 'Which letters are missing? Just tell me the letters.';
const ASK_B = 'Do you mean the letter "B"?';

const session = (n: number, opener: string) => {
  const saved: Array<[string, boolean]> = [];
  const kit = readingKit(lesson, { focus: () => n, onAnswer: (_q, answer, v) => saved.push([answer, v.right]) });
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
  it.each(['缺 oh', '我们老师说 oh。', '圆圆的那个 oh', 'oh？', '是 oh 吗？'])('%s drops the open B, so yes saves nothing', (reply) => {
    const s = session(1, 'bee');
    expect(s.say(reply)).toBe(WHICH);
    s.say('yes');
    expect(s.saved).toEqual([]);
  });

  it.each(['两个 oh。', '都是 oh'])('%s drops the open B, B, so yes saves nothing', (reply) => {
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
  it.each(AFTER_ARTICLE)('"%s" never saves the open B', async (reply) => {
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
  it.each(['会不会是 P', 'how about P', '怎么写 P', 'what is P'])('check_answer("%s") then yes saves nothing', async (reply) => {
    const s = session(1, 'bee');
    await s.check(reply);
    s.say('yes');
    expect(s.saved).toEqual([]);
  });
});

describe('F03 a tag question is not agreement', () => {
  it.each(['对吧', '是吧', '好吧', 'B 对吧', 'B 是吧', 'B 对吧。'])('%s asks again and saves nothing at once', async (reply) => {
    const spoken = session(1, 'bee');
    expect(spoken.say(reply)).toBe(ASK_B);
    const tool = session(1, 'bee');
    await tool.check(reply);
    expect([...spoken.saved, ...tool.saved]).toEqual([]);
  });

  it.each(['B 吧', '应该是 B 吧', '对，B 吧'])('%s is still agreement', (reply) => {
    const s = session(1, 'bee');
    s.say(reply);
    expect(s.saved).toEqual([['b', false]]);
  });
});

it('F03 a report of what someone said asks which letter and saves nothing', () => {
  const s = session(1, '');
  expect(s.say('妈妈说 the letter you。')).toBe(WHICH);
  s.say('yes');
  expect(s.saved).toEqual([]);
});
