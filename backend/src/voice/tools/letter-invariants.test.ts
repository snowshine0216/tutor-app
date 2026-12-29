import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { assessReadingAnswer } from '@tutor/shared';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';
import { askedAfter, violations } from './letter-oracle';
import { BLANKS, random, sentenceTalk, SENTENCES, talk, type Talk, type Token } from './letter-random';
import { relayToolAsk } from './letter-transcript';

const MAIN_RIGHT = new Set<string>(JSON.parse(readFileSync(new URL('./letter-invariants.main.json', import.meta.url), 'utf8')));
const ACCEPTED_LOST: string[] = JSON.parse(readFileSync(new URL('./letter-invariants.accepted.json', import.meta.url), 'utf8'));
const MAIN_SENTENCES: Record<string, unknown> = JSON.parse(readFileSync(new URL('./letter-invariants-sentences.main.json', import.meta.url), 'utf8'));

// F03 root cause: whatever she says around one- and several-letter blanks, spoken and through check_answer, no
// mistake appears that she did not make. Replies are random but seeded, so a failure repeats.
const lesson: KeyedLesson = { id: 'invariants', ...parseLesson(JSON.stringify({ subject: 'english', questions: BLANKS.map(({ mask, key, word }) =>
  ({ kind: 'fill', sentence: `Write the missing letters. ${mask}`, answer: key, accepted: [word], options: [], meaning: '补全单词', prompt: '缺哪个字母？' })) })) };

const session = (n: number) => {
  const saved: Array<[string, boolean]> = [];
  const kit = readingKit(lesson, { judgeAnswers: true, focus: () => n, onAnswer: (_q, answer, v) => saved.push([answer.toLowerCase(), v.right]) });
  let asked = '';
  const hear = (output: string) => { asked = askedAfter(asked, output); };
  const say = (text: string) => { hear(JSON.stringify(kit.resolveTurn(text, n)).replace(/\\"/g, '"')); kit.noteAudioDone(); };
  const check = async (answer: string) => {
    const out = await kit.run([{ callId: answer, name: 'check_answer', args: { n, answer } }]);
    relayToolAsk(kit, out, n);
    hear(JSON.stringify(out).replace(/\\"/g, '"'));
  };
  const graded = (from: number, as = false) => saved.slice(from).filter(([, right]) => right === as).map(([answer]) => answer);
  return { say, check, saved, graded, asked: () => asked };
};

// Whether main's reading grades this reply right (recorded from origin/main in letter-invariants.main.json).
const lostToMain = (t: Talk, graded: number) =>
  !(t.tool && graded > 0) && MAIN_RIGHT.has(`${t.blank}|${t.text}`);

const run = async (t: Talk) => {
  const s = session(t.blank + 1);
  if (t.opener.length) s.say(t.opener.map((x) => x.text).join(' '));
  const pending = s.asked();
  const before = s.saved.length;
  if (t.tool) await s.check(t.text);
  else s.say(t.text);
  const after = s.saved.length;
  const asked = s.asked();
  const atOnce = s.graded(before);
  const rightAtOnce = s.graded(before, true);
  s.say('yes');
  const savedRight = s.graded(before, true).length > 0;
  const mainRight = !savedRight && lostToMain(t, before);
  return violations(t, pending, { atOnce, byYes: s.graded(after), asked, rightAtOnce, mainRight, savedRight });
};

const show = (t: Talk) => `${t.blank + 1}|${t.opener.map((x) => x.text).join(' ')}|${t.text}|${t.tool ? 'tool' : 'spoken'}`;

const OH = /^oh?(?![a-z])/i;
const hasLeadingNoAnswer = (r: readonly Token[]) =>
  r[0]?.text === 'no' && (!r[0].loose || r[1]?.text === '是') && r.slice(1).every((x) => x.kind !== 'refusal');
const hasStrayOrMultiple = (t: Talk) => {
  const { key, word } = BLANKS[t.blank]!;
  const stray = t.reply.some((x) => (x.kind === 'letter' && !key.includes(x.letter!))
    || (x.kind === 'article' && !key.includes('a'))
    || (x.kind === 'word' && !x.text.toLowerCase().replace(/\s+/g, '').startsWith(word)));
  const rightKinds = new Set(t.reply.filter((x) => (x.kind === 'letter' && key.includes(x.letter!))
    || (x.kind === 'word' && x.text.toLowerCase().replace(/\s+/g, '') === word)).map((x) => x.kind));
  return stray || rightKinds.size > 1;
};

// Deliberate T112 changes that save nothing and never create a mistake, judged from the reply pieces.
const changedOnPurpose = (t: Talk): boolean => {
  const { key } = BLANKS[t.blank]!;
  const r = t.reply;
  // A refusal anywhere, except a leading "no" followed by a pause or "是" and then the answer.
  if (r.some((x) => x.kind === 'refusal') && !hasLeadingNoAnswer(r)) return true;
  // Question words or question marks with unknown Chinese in the reply.
  if (r.some((x) => x.text === '什么是')) return true;
  if (r.some((x) => /^(?:妈妈说|哈哈)$/.test(x.text)) && /[?？]|吗/.test(t.text)) return true;
  // More than one different answer or stray letters around the answer.
  if (hasStrayOrMultiple(t)) return true;
  // Only "oh" and agreement on a blank that misses an O.
  if (key.includes('o') && r.some((x) => OH.test(x.text)) && r.every((x) => x.kind === 'yes' || OH.test(x.text))) return true;
  return false;
};

it('F03 invariants: a letter mistake is saved only for letters she named or agreed to', { meta: { guards: ['R233.52'] }, timeout: 60_000 }, async () => {
  const r = random(20261222);
  const talks = Array.from({ length: 20000 }, () => talk(r));
  const results = await Promise.all(talks.map(async (t) => ({ t, found: await run(t) })));
  expect(results.filter(({ found }) => found.mistakes.length).map(({ t, found }) => `${show(t)} -> ${found.mistakes.join()}`).slice(0, 20)).toEqual([]);
  // Seeded, so the list is exact; each saves nothing and is asked again.
  expect(results.filter(({ t, found }) => found.lost && !changedOnPurpose(t)).map(({ t }) => show(t))).toEqual(ACCEPTED_LOST);
});

const HESITATIONS = ['', 'um', 'uh', 'hmm', 'er', 'ah'];

it('F03 invariants: a right form among hesitations is graded right', { meta: { guards: ['R233.53'] } }, () => {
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

const sentences = parseLesson(JSON.stringify({ subject: 'english', questions: SENTENCES.map(([sentence, answer]) =>
  ({ kind: 'fill', sentence, answer, options: [], meaning: '补全单词', prompt: '缺哪个字母？' })) })).questions;

it('F03 invariants: a sentence with I and a around its blank is read as main reads it', { meta: { guards: ['R233.147'] } }, () => {
  const r = random(11);
  const talks = Array.from({ length: 3000 }, () => sentenceTalk(r));
  const differ = talks.filter(({ sentence, text }) => JSON.stringify(assessReadingAnswer(sentences[sentence]!, text))
    !== JSON.stringify(MAIN_SENTENCES[`${sentence}|${text}`]));
  expect(differ.slice(0, 20)).toEqual([]);
});
