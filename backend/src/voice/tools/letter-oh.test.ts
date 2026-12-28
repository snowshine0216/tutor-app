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

const SOUP = sheet('s o _ p', 'u');
const AGREEMENTS = ['Oh, yes!', 'oh yeah', 'oh yep', 'oh yup', 'oh okay', 'oh ok', 'oh sure', 'oh right', 'oh correct', 'oh that\'s right',
  'oh，对', 'oh 是的', 'oh 是', 'oh 好的', 'oh 嗯', 'oh 对呀', 'oh 没错', 'o yes', 'oh yes yes', 'oh, oh yes', 'oh yes please', 'yes, oh yes'];

describe('F03 "oh" before an agreement is no letter', () => {
  it.each(AGREEMENTS)('"%s" is her yes to the letter asked about', { meta: { guards: ['R233.187'], cases: ['F03 "oh" before an agreement is no letter "Oh, yes!" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh yeah" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh yep" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh yup" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh okay" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh ok" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh sure" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh right" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh correct" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh that\'s right" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh，对" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh 是的" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh 是" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh 好的" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh 嗯" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh 对呀" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh 没错" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "o yes" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh yes yes" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh, oh yes" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "oh yes please" is her yes to the letter asked about', 'F03 "oh" before an agreement is no letter "yes, oh yes" is her yes to the letter asked about'] } }, async (reply) => {
    expect((await talk(SOUP, ['you', reply])).saved).toEqual(['u:true']);
  });

  it.each(AGREEMENTS)('check_answer("%s") confirms nothing and does not turn into O', { meta: { guards: ['R233.188'], cases: ['F03 "oh" before an agreement is no letter check_answer("Oh, yes!") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh yeah") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh yep") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh yup") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh okay") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh ok") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh sure") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh right") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh correct") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh that\'s right") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh，对") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh 是的") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh 是") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh 好的") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh 嗯") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh 对呀") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh 没错") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("o yes") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh yes yes") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh, oh yes") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("oh yes please") confirms nothing and does not turn into O', 'F03 "oh" before an agreement is no letter check_answer("yes, oh yes") confirms nothing and does not turn into O'] } }, async (reply) => {
    const { saved, said } = await talk(SOUP, ['you', `T:${reply}`]);
    expect(saved).toEqual([]);
    expect(said[1]).not.toContain('\\"O\\"');
    expect((await talk(SOUP, ['you', `T:${reply}`, 'yes'])).saved).toEqual(['u:true']);
  });

  it.each(AGREEMENTS)('"%s" with no letter asked about names nothing', { meta: { guards: ['R233.189'], cases: ['F03 "oh" before an agreement is no letter "Oh, yes!" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh yeah" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh yep" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh yup" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh okay" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh ok" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh sure" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh right" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh correct" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh that\'s right" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh，对" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh 是的" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh 是" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh 好的" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh 嗯" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh 对呀" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh 没错" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "o yes" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh yes yes" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh, oh yes" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "oh yes please" with no letter asked about names nothing', 'F03 "oh" before an agreement is no letter "yes, oh yes" with no letter asked about names nothing'] } }, async (reply) => {
    for (const lesson of [SOUP, sheet('a _ _ l e', 'pp')]) for (const turns of [[reply, 'yes'], [`T:${reply}`, 'yes']]) {
      const { saved, said } = await talk(lesson, turns);
      expect(saved, turns.join(' | ')).toEqual([]);
      expect(said.join(), turns.join(' | ')).not.toContain('Do you mean');
    }
  });

  it('confirms O on oh + agreement where O is not missing, and keeps records where O is the key', { meta: { guards: ['R233.190'] } }, async () => {
    expect((await talk(SOUP, ['oh', 'oh right'])).saved).toEqual(['o:false']);
    expect((await talk(SOUP, ['oh', 'oh okay'])).saved).toEqual(['o:false']); // I5: oh before an agreement is a yes
    const dog = sheet('d _ g', 'o');
    for (const turns of [['oh yes', 'yes'], ['you', 'oh yes', 'yes'], ['oh', 'oh right']]) {
      expect((await talk(dog, turns)).saved, turns.join(' | ')).toEqual(['o:true']);
    }
    expect((await talk(sheet('b _ _ k', 'oo'), ['oh oh', 'yes'])).saved).toEqual(['oo:true']);
  });

  it.each(['oh yes?', 'oh um yes', 'um, oh yes'])('"%s" is not a yes: the same letter is asked again', { meta: { guards: ['R233.191'], cases: ['F03 "oh" before an agreement is no letter "oh yes?" is not a yes: the same letter is asked again', 'F03 "oh" before an agreement is no letter "oh um yes" is not a yes: the same letter is asked again', 'F03 "oh" before an agreement is no letter "um, oh yes" is not a yes: the same letter is asked again'] } }, async (reply) => {
    for (const way of [reply, `T:${reply}`]) {
      const { saved, said } = await talk(SOUP, ['you', way]);
      expect(saved, way).toEqual([]);
      expect(said[1], way).toContain('U');
      expect((await talk(SOUP, ['you', way, 'yes'])).saved, way).toEqual(['u:true']);
    }
  });

  it('leaves the other readings of "oh" as they were', { meta: { guards: ['R233.192'] } }, async () => {
    for (const reply of ['oh', 'it is oh', 'the letter oh', 'oh um']) {
      expect((await talk(SOUP, [reply])).said[0], reply).toBe('The blank is the letter "O". Right?');
    }
    expect((await talk(SOUP, ['you', 'yes, oh'])).said[1]).toBe('The blank is the letter "O". Right?');
    expect((await talk(SOUP, ['oh, you'])).said[0]).toBe('The blank is the letter "U". Right?');
    expect((await talk(SOUP, ['you', 'oh no', 'yes'])).saved).toEqual([]);
    expect((await talk(sheet('y _ s', 'e'), ['oh yes'])).saved).toEqual(['yes:true']);
    expect((await talk(sheet('y e _', 's'), ['bee', 'oh sure', 'yes'])).saved).toEqual(['yes:true']);
  });

  // Her next word may be the answer itself, so the question stays open instead of taking the agreement.
  it.each([['y e _', 's', 'yes'], ['o k _ y', 'a', 'okay'], ['_ight', 'r', 'right']])('on %s the letter is asked again, and "%s" then the word is right', { meta: { guards: ['R233.193'], cases: ['F03 "oh" before an agreement is no letter on y e _ the letter is asked again, and "s" then the word is right', 'F03 "oh" before an agreement is no letter on o k _ y the letter is asked again, and "a" then the word is right', 'F03 "oh" before an agreement is no letter on _ight the letter is asked again, and "r" then the word is right'] } }, async (sentence, key, word) => {
    const lesson = sheet(sentence, key);
    const { saved, said } = await talk(lesson, ['bee', 'oh sure']);
    expect(saved).toEqual([]);
    expect(said[1]).toBe('The blank is the letter "B". Right?');
    expect((await talk(lesson, ['bee', 'oh sure', word])).saved).toEqual([`${word}:true`]);
  });
});
