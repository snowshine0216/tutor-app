import { describe, expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';

// L1 rule 2 and L2 rule 3 name these words one by one; this test pins what each does while "Do you mean the letter B?" is open.
const sheet = (mask: string, key: string, word: string): KeyedLesson => ({ id: word, ...parseLesson(JSON.stringify({ subject: 'english',
  questions: [[mask, key, word], ['z _ o', 'o', 'zoo']].map(([sentence, answer, whole]) => ({ kind: 'fill', sentence, answer, accepted: [whole], options: [], meaning: '补全单词', prompt: '缺哪个字母？' })) })) });
const lastBlanked = (word: string) => sheet([...word.slice(0, -1), '_'].join(' '), word.slice(-1), word);

const session = (lesson: KeyedLesson) => {
  const saved: string[] = [];
  const kit = readingKit(lesson, { judgeAnswers: true, focus: () => 1, onAnswer: (_n, a, v) => saved.push(`${a} ${v.right ? 'right' : 'wrong'}`) });
  const say = (text: string) => { const turn = kit.resolveTurn(text, 1); kit.noteAudioDone(); return 'speak' in turn ? turn.speak ?? turn.kind : turn.kind; };
  const check = (answer: string) => kit.run([{ callId: answer, name: 'check_answer', args: { n: 1, answer } }]);
  return { saved, say, check };
};

const SPOKEN = [
  ['confirms B', ['yes', 'yeah', 'yep', 'yup', 'ok', 'okay', 'sure', '好', '好的', '对', '是', '是的', '嗯'], /^Not quite, "b"/, 'b wrong'],
  ['drops B', ['no', 'nope', 'nah', 'not yet', '不', '不是', '不对', '不要', '不用'], /^Okay\. Which letter goes in the blank\?$/, ''],
  ['moves on', ['next', 'skip', 'go on', '下一题', '跳过', '继续'], /^Question 2/, ''],
  ['asks about B again', ['可以', '行', '要', '懂了', '明白', '明白了', '知道了', '等一下', '再说一次'], /^The blank is the letter "B"\. Right\?$/, ''],
  ['asks which letter', ['wait', 'got it', 'understand', 'I understand', 'help'], /^Tell me like this: the blank is Z\. Which letter goes in the blank\?$/, ''],
  ['reads the question again', ['repeat', 'say it again', 'please repeat', '再说一遍', '再读一遍', '重读'], /^Question 1/, ''],
] as const;

const UNCLEAR_OPEN = new Set(['懂了', '明白', '明白了', '知道了', '等一下', '再说一次']);

describe('F03 bare words on an open letter question', () => {
  it.each(SPOKEN)('spoken: %s', { meta: { guards: ['R233.164'], cases: [
    'F03 bare words on an open letter question spoken: confirms B',
    'F03 bare words on an open letter question spoken: drops B',
    'F03 bare words on an open letter question spoken: moves on',
    'F03 bare words on an open letter question spoken: asks about B again',
    'F03 bare words on an open letter question spoken: asks which letter',
    'F03 bare words on an open letter question spoken: reads the question again',
  ] } }, (_what, words, answer, saves) => {
    for (const word of words) {
      const { saved, say } = session(sheet('s o _ p', 'u', 'soup'));
      say('bee');
      const expected = word === 'help' ? /^continue$/ : UNCLEAR_OPEN.has(word) ? /^Tell me like this: the blank is Z\. Which letter goes in the blank\?$/ : answer;
      expect(say(word), word).toMatch(expected);
      expect(saved.join(), word).toBe(saves);
    }
  });

  it('the word of its own blank is her answer, except next, skip, repeat and the help words', { meta: { guards: ['R233.165'] } }, async () => {
    const recorded = async (word: string, tool: boolean) => {
      const { saved, say, check } = session(lastBlanked(word));
      say('bee');
      if (tool) await check(word); else say(word);
      return saved.join();
    };
    for (const word of ['yes', 'okay', 'sure', 'nope', 'wait', 'understand', 'help']) {
      expect([await recorded(word, false), await recorded(word, true)], word).toEqual([`${word} right`, `${word} right`]);
    }
    for (const word of ['next', 'skip']) expect([await recorded(word, false), await recorded(word, true)], word).toEqual(['', `${word} right`]);
    for (const word of ['repeat', 'hint', 'meaning', 'translate', 'confused', 'pronounce']) {
      expect([await recorded(word, false), await recorded(word, true)], word).toEqual(['', '']);
    }
  });
});
