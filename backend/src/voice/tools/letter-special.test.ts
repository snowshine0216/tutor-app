import { judgeReading, letterBlank, readAsMain } from '@tutor/shared';
import { describe, expect, it } from 'vitest';
import { parseLesson, type KeyedLesson, type KeyedQuestion } from '../../brain/reading';
import { needsHelp } from '../../brain/reading-intent';
import { readingKit } from './reading';
import { AFFIRMATION, DECLINE, REREAD } from './reading-action';
import { SPECIAL_WORDS } from './letter-words';

// F03 the class: a blank's own word may also be a command, a yes, a no, a letter name or framing. With one letter of
// each such word blanked, whatever main records as right is recorded as right, and never as a mistake.
const sheet = (word: string, at: number): KeyedLesson => ({ id: `${word}${at}`, ...parseLesson(JSON.stringify({ subject: 'english', questions: [
  { kind: 'fill', sentence: `Fill in: ${[...word].map((c, i) => (i === at ? '_' : c)).join(' ')}`, answer: word[at], accepted: [word], options: [], meaning: '补全单词', prompt: '缺哪个字母？' },
  { kind: 'fill', sentence: 'z _ o', answer: 'o', options: [], meaning: '补全单词', prompt: '缺哪个字母？' }] })) });

const BLANKS = SPECIAL_WORDS.flatMap((word) => [...word].map((_, at) => ({ word, lesson: sheet(word, at) })))
  .filter(({ lesson }) => letterBlank(lesson.questions[0]!));

const VARIANTS = [(w: string) => w, (w: string) => `${w}?`, (w: string) => `${w}.`, (w: string) => `${w}, please`,
  (w: string) => `${w} 下一题`, (w: string) => `yes, ${w}`, (w: string) => `no, ${w}`, (w: string) => `um, ${w}`];

// Main's turn: spoken, a bare repeat, skip, yes, no or help is that command; a tool call only when not the word itself.
const SKIP = /^(?:(?:耶|好|嗯|那|走吧|继续)[，,\s]*)*(?:下一题|换下一题|跳过|跳过这题|next|next one|skip|go to the next one)(?:[，,\s]*(?:下一题|next|next one))*[.!。！？\s]*$/i;
const NEXT = /(?:[，,\s]+|\b)(?:下一题|跳过|next one|next)[.!。！？\s]*$/i;
const takes = (q: KeyedQuestion, said: string) => {
  const a = readAsMain(q, said);
  if (a.kind === 'verdict') return a.verdict.right;
  return a.kind === 'confirm' && a.reason !== 'ambiguous' && Boolean(judgeReading(q, a.candidate)?.right);
};
const mainRight = (q: KeyedQuestion, word: string, said: string, tool: boolean) => {
  const command = REREAD.test(said) || ((!tool || said.replace(/[.?!\s]+$/, '') !== word) && [SKIP, AFFIRMATION, DECLINE].some((re) => re.test(said)));
  return !command && !needsHelp(said) && [said, said.replace(NEXT, '')].some((t) => takes(q, t));
};

const run = async (lesson: KeyedLesson, reply: string, opener: string, tool: boolean) => {
  const saved: boolean[] = [];
  const kit = readingKit(lesson, { focus: () => 1, onAnswer: (_q, _a, v) => saved.push(v.right) });
  const say = (text: string) => { kit.resolveTurn(text, 1); kit.noteAudioDone(); };
  if (opener) say(opener);
  if (tool) await kit.run([{ callId: reply, name: 'check_answer', args: { n: 1, answer: reply } }]);
  else say(reply);
  say('yes');
  return saved;
};

const waysOf = (word: string) => ['', word.includes('j') ? 'zee' : 'jay']
  .flatMap((opener) => [false, true].map((tool) => ({ opener, tool })));
const casesOf = ({ word, lesson }: (typeof BLANKS)[number]) => VARIANTS
  .flatMap((vary) => waysOf(word).map((way) => ({ word, lesson, reply: vary(word), ...way })));

const cases = BLANKS.flatMap(casesOf).filter((c) => mainRight(c.lesson.questions[0]!, c.word, c.reply, c.tool));

describe('F03 a blank whose word is special to some list', () => {
  it('covers the command, yes, no and letter-name words', { meta: { guards: ['R233.160'] } }, () => {
    expect(BLANKS.map((b) => b.word)).toEqual(expect.arrayContaining(['next', 'skip', 'yes', 'okay', 'nope', 'not', 'right', 'help', 'please', 'bee', 'you', 'the']));
    expect(cases.length).toBeGreaterThan(1000);
  });

  it('records every answer main records as right, and no mistake, then yes', { meta: { guards: ['R233.161'] }, timeout: 60_000 }, async () => {
    const results = await Promise.all(cases.map(async (c) => ({ c, saved: await run(c.lesson, c.reply, c.opener, c.tool) })));
    expect(results.filter(({ saved }) => !saved.includes(true) || saved.includes(false))
      .map(({ c, saved }) => `${c.lesson.id}|${c.opener}|${c.reply}|${c.tool ? 'tool' : 'spoken'} -> ${saved.join() || '-'}`)).toEqual([]);
  });

  // L1 rule 2: a bare yes or no word is her answer when it is the blank's own word; next and skip stay commands.
  it('takes a bare yes or no word as her answer to its own blank, and moves on at next and skip', { meta: { guards: ['R233.162'] } }, () => {
    const said = ([word, at, reply]: readonly [string, number, string]) => {
      const kit = readingKit(sheet(word, at), { focus: () => 1 });
      kit.resolveTurn('bee', 1); kit.noteAudioDone();
      const turn = kit.resolveTurn(reply, 1);
      return 'speak' in turn && turn.speak?.startsWith('Great job') ? 'right' : turn.kind;
    };
    expect(([['yes', 2, 'yes'], ['okay', 1, 'okay.'], ['nope', 1, 'nope'], ['wait', 2, 'wait']] as const).map(said)).toEqual(['right', 'right', 'right', 'right']);
    expect(([['next', 2, 'next'], ['skip', 3, 'skip']] as const).map(said)).toEqual(['advance', 'advance']);
  });
});

// L2 rule 3: a repeat request reads the question again and closes the letter question.
describe('F03 a repeat request closes the letter question', () => {
  it.each(['再说一遍', 'say it again', 'please repeat', 'read the question again', '重读'])('"%s": a later yes saves nothing', { meta: { guards: ['R233.163'], cases: [
    'F03 a repeat request closes the letter question "再说一遍": a later yes saves nothing',
    'F03 a repeat request closes the letter question "say it again": a later yes saves nothing',
    'F03 a repeat request closes the letter question "please repeat": a later yes saves nothing',
    'F03 a repeat request closes the letter question "read the question again": a later yes saves nothing',
    'F03 a repeat request closes the letter question "重读": a later yes saves nothing',
  ] } }, async (ask) => {
    for (const tool of [false, true]) {
      expect(await run(sheet('soup', 2), ask, 'pea', tool)).toEqual([]);
    }
  });
});

// Main asks back the word as heard. Taking the hesitation out first may leave words it cannot read.
describe('F03 a right answer main asks back from the words as heard', () => {
  it.each([['you', 'next 呃 you?', 1], ['you', 'ah 老师 next，you。oh！', 1], ['you', 'ah，you? hmm。呃? sure, hmm?', 1],
    ['bee', '呃, bee, sure。', 1]])('%s: "%s" is recorded as right and never as a mistake', { meta: { guards: ['R233.166'], cases: [
      'F03 a right answer main asks back from the words as heard you: "next 呃 you?" is recorded as right and never as a mistake',
      'F03 a right answer main asks back from the words as heard you: "ah 老师 next，you。oh！" is recorded as right and never as a mistake',
      'F03 a right answer main asks back from the words as heard you: "ah，you? hmm。呃? sure, hmm?" is recorded as right and never as a mistake',
      'F03 a right answer main asks back from the words as heard bee: "呃, bee, sure。" is recorded as right and never as a mistake',
    ] } }, async (word, reply, at) => {
    for (const opener of ['', 'jay']) for (const tool of [false, true]) {
      expect(await run(sheet(word, at), reply, opener, tool), `${opener}|${tool}`).toEqual([true]);
    }
  });
});
