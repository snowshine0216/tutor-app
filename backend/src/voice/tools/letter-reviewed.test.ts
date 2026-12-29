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
  const kit = readingKit(lesson, { judgeAnswers: true, focus: () => focus, onAnswer: (_n, a, v) => saved.push(`${a}:${v.right}`) });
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

  it.each(['the next', 'it is the next', 'The next.'])('"%s" is recorded as right, also with a letter open and by check_answer', { meta: { guards: ['R233.167'], cases: [
    'F03 the word next is her answer "the next" is recorded as right, also with a letter open and by check_answer',
    'F03 the word next is her answer "it is the next" is recorded as right, also with a letter open and by check_answer',
    'F03 the word next is her answer "The next." is recorded as right, also with a letter open and by check_answer',
  ] } }, async (reply) => {
    for (const lesson of streets) for (const turns of [[reply], ['bee', reply], [`T:${reply}`], ['bee', `T:${reply}`]]) {
      const { saved } = await talk(lesson, turns);
      expect(saved, turns.join(' | ')).toHaveLength(1);
      expect(saved[0]).toMatch(/:true$/);
    }
  });

  it.each(['a next', 'my next'])('"%s" then yes stores no mistake', { meta: { guards: ['R233.168'], cases: [
    'F03 the word next is her answer "a next" then yes stores no mistake',
    'F03 the word next is her answer "my next" then yes stores no mistake',
  ] } }, async (reply) => {
    for (const lesson of streets) for (const turns of [[reply, 'yes'], ['bee', reply, 'yes'], [`T:${reply}`, 'yes']]) {
      const { saved } = await talk(lesson, turns);
      expect(saved.filter((s) => s.endsWith(':false')), turns.join(' | ')).toEqual([]);
      expect(saved).toHaveLength(1);
    }
  });

  it('"e next" and "Orange 下一题" still grade and move on once, and bare "next" still moves on', { meta: { guards: ['R233.169'] } }, async () => {
    expect(await talk(streets[0]!, ['e next'])).toMatchObject({ saved: ['e:true'], focus: 2 });
    expect(await talk(sheet('I like or_nge.', 'a'), ['Orange 下一题'])).toMatchObject({ saved: ['orange:true'], focus: 2 });
    expect(await talk(streets[0]!, ['next'])).toMatchObject({ saved: [], focus: 2 });
    expect(await talk(streets[0]!, ['bee', 'next'])).toMatchObject({ saved: [], focus: 2 });
  });
});

const HYPHENATED = [['g o o d b _ e', 'y', 'good-bye'], ['x-r_y', 'a', 'x-ray'], ['T-sh_rt', 'i', 'T-shirt'], ['yo-y_', 'o', 'yo-yo']] as const;
const WAYS = [(w: string) => [w, 'yes'], (w: string) => [`it's ${w}`, 'yes'], (w: string) => [`T:${w}`, 'yes'],
  (w: string) => ['jay', w, 'yes'], (w: string) => ['jay', `T:${w}`, 'yes'], (w: string) => [`${w} next`, 'yes']];

// Speech recognition may hyphenate the right word; that is the spaced spelling, never a new answer.
describe('F03 a hyphen in the right word', () => {
  it.each(HYPHENATED)('%s: "%s" hyphenated behaves as spaced', { meta: { guards: ['R233.170'], cases: [
    'F03 a hyphen in the right word g o o d b _ e: "y" hyphenated behaves as spaced',
    'F03 a hyphen in the right word x-r_y: "a" hyphenated behaves as spaced',
    'F03 a hyphen in the right word T-sh_rt: "i" hyphenated behaves as spaced',
    'F03 a hyphen in the right word yo-y_: "o" hyphenated behaves as spaced',
  ] } }, async (sentence, answer, word) => {
    for (const way of WAYS) {
      const [hyphened, spaced] = await Promise.all([way(word), way(word.replace('-', ' '))].map((turns) => talk(sheet(sentence, answer), turns)));
      expect(hyphened, way(word).join(' | ')).toEqual(spaced);
      expect(hyphened!.saved.filter((s) => s.endsWith(':false'))).toEqual([]);
    }
  });

  it('records "good-bye" and "it\'s good-bye" as right', { meta: { guards: ['R233.171'] } }, async () => {
    for (const turns of [['good-bye', 'yes'], ["it's good-bye"], ['jay', 'good-bye', 'yes']]) {
      expect((await talk(sheet('g o o d b _ e', 'y'), turns)).saved, turns.join(' | ')).toEqual(['goodbye:true']);
    }
  });

  it('does not mark a hyphenated wrong word at once and leaves spelled letters as they were', { meta: { guards: ['R233.172'] } }, async () => {
    const bye = sheet('g o o d b _ e', 'y');
    expect((await talk(bye, ['good-boy', 'yes'])).saved).toEqual([]);
    expect((await talk(bye, ['g-o-o-d-b-y-e'])).saved).toEqual((await talk(bye, ['g o o d b y e'])).saved);
    expect((await talk(sheet('a _ _ l e', 'pp'), ['p-p'])).said).toEqual((await talk(sheet('a _ _ l e', 'pp'), ['p p'])).said);
  });
});
