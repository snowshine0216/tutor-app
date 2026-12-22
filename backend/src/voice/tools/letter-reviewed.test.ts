import { describe, expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';

const q = (sentence: string, answer: string) => ({ kind: 'fill', sentence, answer, options: [], meaning: '补全单词', prompt: '缺哪个字母？' });
const sheet = (sentence: string, answer: string): KeyedLesson =>
  ({ id: sentence, ...parseLesson(JSON.stringify({ subject: 'english', questions: [q(sentence, answer), q('z _ o', 'o')] })) });

// Turns are spoken, or check_answer when written "T:words"; what was saved and said comes back.
const talk = async (lesson: KeyedLesson, turns: readonly string[]) => {
  const saved: string[] = [];
  const said: string[] = [];
  let focus = 1;
  const kit = readingKit(lesson, { focus: () => focus, onAnswer: (_n, a, v) => saved.push(`${a}:${v.right}`) });
  for (const text of turns) {
    if (text.startsWith('T:')) {
      const [out] = await kit.run([{ callId: text, name: 'check_answer', args: { n: focus, answer: text.slice(2) } }]);
      said.push(JSON.stringify(out!.output));
      continue;
    }
    const out = kit.resolveTurn(text, focus);
    if (out.kind === 'advance') focus = out.nextN;
    said.push(out.kind === 'advance' || out.kind === 'reply' ? out.speak : out.kind);
    kit.noteAudioDone();
  }
  return { saved, said, focus };
};

// The blank's own word is "next": behind an article or a frame it is her answer, not a request to move on.
describe('F03 the word next is her answer', () => {
  const streets = [sheet('Turn right at the n_xt street.', 'e'), sheet('n e _ t', 'x')];

  it.each(['the next', 'it is the next', 'The next.'])('"%s" is recorded as right, also with a letter open and by check_answer', async (reply) => {
    for (const lesson of streets) for (const turns of [[reply], ['bee', reply], [`T:${reply}`], ['bee', `T:${reply}`]]) {
      const { saved } = await talk(lesson, turns);
      expect(saved, turns.join(' | ')).toHaveLength(1);
      expect(saved[0]).toMatch(/:true$/);
    }
  });

  it.each(['a next', 'my next'])('"%s" then yes stores no mistake', async (reply) => {
    for (const lesson of streets) for (const turns of [[reply, 'yes'], ['bee', reply, 'yes'], [`T:${reply}`, 'yes']]) {
      const { saved } = await talk(lesson, turns);
      expect(saved.filter((s) => s.endsWith(':false')), turns.join(' | ')).toEqual([]);
      expect(saved).toHaveLength(1);
    }
  });

  it('"e next" and "Orange 下一题" still grade and move on once, and bare "next" still moves on', async () => {
    expect(await talk(streets[0]!, ['e next'])).toMatchObject({ saved: ['e:true'], focus: 2 });
    expect(await talk(sheet('I like or_nge.', 'a'), ['Orange 下一题'])).toMatchObject({ saved: ['orange:true'], focus: 2 });
    expect(await talk(streets[0]!, ['next'])).toMatchObject({ saved: [], focus: 2 });
    expect(await talk(streets[0]!, ['bee', 'next'])).toMatchObject({ saved: [], focus: 2 });
  });
});
