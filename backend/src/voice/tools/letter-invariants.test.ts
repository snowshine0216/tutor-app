import { expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';
import { violations } from './letter-oracle';
import { BLANKS, random, talk, type Talk } from './letter-random';

// F03 root cause: whatever she says around one- and several-letter blanks, spoken and through check_answer, no
// mistake appears that she did not make. Replies are random but seeded, so a failure repeats.
const lesson: KeyedLesson = { id: 'invariants', ...parseLesson(JSON.stringify({ subject: 'english', questions: BLANKS.map(({ mask, key, word }) =>
  ({ kind: 'fill', sentence: `Write the missing letters. ${mask}`, answer: key, accepted: [word], options: [], meaning: '补全单词', prompt: '缺哪个字母？' })) })) };

const ASKED = /(?:Do you mean the letters? |问：Do you mean the letters? )\\?"([A-Z, ]+)\\?"/;

const session = (n: number) => {
  const saved: Array<[string, boolean]> = [];
  const kit = readingKit(lesson, { focus: () => n, onAnswer: (_q, answer, v) => saved.push([answer.toLowerCase(), v.right]) });
  let asked = '';
  const hear = (output: string) => { asked = ASKED.exec(output)?.[1]?.replace(/, /g, '').toLowerCase() ?? asked; };
  const say = (text: string) => { hear(JSON.stringify(kit.resolveTurn(text, n)).replace(/\\"/g, '"')); kit.noteAudioDone(); };
  const check = async (answer: string) => hear(JSON.stringify(await kit.run([{ callId: answer, name: 'check_answer', args: { n, answer } }])).replace(/\\"/g, '"'));
  const wrong = (from: number) => saved.slice(from).filter(([, right]) => !right).map(([answer]) => answer);
  return { say, check, saved, wrong, asked: () => asked };
};

const run = async (t: Talk) => {
  const s = session(t.blank + 1);
  if (t.opener.length) s.say(t.opener.map((x) => x.text).join(' '));
  const pending = s.asked();
  const before = s.saved.length;
  if (t.tool) await s.check(t.text);
  else s.say(t.text);
  const after = s.saved.length;
  const asked = s.asked();
  const atOnce = s.wrong(before);
  s.say('yes');
  return violations(t, pending, { atOnce, byYes: s.wrong(after), asked });
};

const show = (t: Talk) => `${t.blank + 1}|${t.opener.map((x) => x.text).join(' ')}|${t.text}|${t.tool ? 'tool' : 'spoken'}`;

it('F03 invariants: a letter mistake is saved only for letters she named or agreed to', async () => {
  const r = random(20261222);
  const talks = Array.from({ length: 20000 }, () => talk(r));
  const results = await Promise.all(talks.map(async (t) => ({ t, bad: await run(t) })));
  expect(results.filter(({ bad }) => bad.length).map(({ t, bad }) => `${show(t)} -> ${bad.join()}`).slice(0, 20)).toEqual([]);
}, 60_000);

const HESITATIONS = ['', 'um', 'uh', 'hmm', 'er', 'ah'];

it('F03 invariants: a right form among hesitations is graded right', () => {
  const r = random(7);
  const cases = Array.from({ length: 2000 }, () => {
    const blank = Math.floor(r.next() * BLANKS.length);
    const { key, word } = BLANKS[blank]!;
    const form = r.pick([[...key].join(' '), word, [...word].join(' ')]);
    return { n: blank + 1, text: [r.pick(HESITATIONS), form, r.pick(HESITATIONS)].filter(Boolean).join(r.pick([' ', ', '])) };
  });
  const lost = cases.filter(({ n, text }) => { const s = session(n); s.say(text); return !s.saved.some(([, right]) => right); });
  expect(lost).toEqual([]);
});
