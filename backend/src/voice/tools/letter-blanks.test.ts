import { describe, expect, it } from 'vitest';
import { parseLesson } from '../../brain/reading';
import { readingKit } from './reading';

const WORDS = ['cat', 'dog', 'moon', 'see', 'tree', 'apple', 'water', 'happy', 'three', 'school', 'banana', 'am', 'is', 'an', 'at', 'it', 'eat', 'ant', 'away', 'idea', 'ice', 'air'];
const FRAMES = ['%', 'It is a %.', 'I see %.', '% is big.', "It's a %.", 'I % a girl.'];

type Case = { sentence: string; mask: string; key: string; word: string; clue: string; accepted: string[] };

const casesForMask = (w: string, mask: string, slice: string): Case[] =>
  FRAMES.flatMap((f) => {
    const sentence = f.replace('%', mask);
    return ([[slice, ''], [w, ''], [slice, w]] as const)
      .map(([key, clue]) => ({ sentence, mask, key, word: w, clue, accepted: key === w ? [] : [w] }));
  });

const casesForSpan = (w: string, i: number, n: number): Case[] => {
  const slice = w.slice(i, i + n);
  return [...new Set([n, 1, 2, 4])].flatMap((u) => [true, false].flatMap((spaced) => {
    const gap = spaced && u === n ? Array(u).fill('_').join(' ') : '_'.repeat(u);
    const mask = [...w.slice(0, i), gap, ...w.slice(i + n)].filter(Boolean).join(spaced ? ' ' : '');
    return casesForMask(w, mask, slice);
  }));
};

const casesForWord = (w: string): Case[] =>
  Array.from({ length: w.length }, (_, i) => i).flatMap((i) =>
    Array.from({ length: Math.min(3, w.length - 1) }, (_, d) => d + 1)
      .filter((n) => i + n <= w.length)
      .flatMap((n) => casesForSpan(w, i, n)));

const buildCases = (): Case[] => WORDS.flatMap(casesForWord);

// The only blanks origin/main itself leaves unresolved in this generator are 2-token spaced masks (e.g. `_ t`, `c _`)
// and 8 article-adjacent cases where letterBlank is undefined so main's spec applies.
const MAIN_UNRESOLVED = new Set([
  'I a _ _ a girl.|nt|ant', 'I a _ _ _ a girl.|way|away', 'I _ _ _ a a girl.|ide|idea',
  'It is a i ____ a.|de|idea', "It's a i ____ a.|de|idea", 'I i ____ a a girl.|de|idea',
  'I i _ _ _ a girl.|dea|idea', 'I a _ _ a girl.|ir|air',
]);
const isMainUnresolved = (c: Case): boolean =>
  c.mask.split(' ').length === 2 || MAIN_UNRESOLVED.has(`${c.sentence}|${c.key}|${c.clue}`);

const runReply = (c: Case, reply: string): { resolved: boolean; ok: boolean } => {
  const q = { kind: 'fill', sentence: c.sentence, answer: c.key, accepted: c.accepted, evidence: c.clue, options: [], meaning: 'm', prompt: 'What is it?' };
  const lesson = { id: 'x', ...parseLesson(JSON.stringify({ subject: 'english', questions: [q, q] })) };
  const resolved = lesson.questions[0]!.answerSpec?.kind === 'english-fill';
  const saved: Array<[number, string, boolean]> = [];
  const kit = readingKit(lesson, { judgeAnswers: true, focus: () => 1, onAnswer: (n, a, v) => saved.push([n, a, v.right]) });
  kit.resolveTurn(reply, 1);
  return { resolved, ok: Boolean(saved.length && saved[0]![2]) };
};

// Spaced masks adjacent to printed `a`/`I` or `I see _ s.`/`_ t.` where origin/main also refuses the whole word.
const MAIN_WORD_REFUSED = new Set([
  'I __ a a girl.|ide', 'I ____ a a girl.|ide',
  'I a __ a girl.|m', 'I a __ a girl.|n', 'I a __ a girl.|t', 'I a __ a girl.|way',
  'I a ____ a girl.|ir', 'I a ____ a girl.|m', 'I a ____ a girl.|n', 'I a ____ a girl.|nt',
  'I a ____ a girl.|t', 'I a ____ a girl.|way',
  'I see _ s.|i', 'I see _ t.|i', 'I see __ s.|i', 'I see __ t.|i', 'I see ____ s.|i', 'I see ____ t.|i',
  'It is a __ a.|ide', 'It is a ____ a.|ide',
  'It is a a __.|m', 'It is a a __.|n', 'It is a a __.|t', 'It is a a __.|way',
  'It is a a ____.|ir', 'It is a a ____.|m', 'It is a a ____.|n', 'It is a a ____.|nt',
  'It is a a ____.|t', 'It is a a ____.|way',
  'It is a i ____.|dea', 'It is a i ____.|ce',
  "It's a __ a.|ide", "It's a ____ a.|ide",
  "It's a a ____.|ir", "It's a a ____.|nt", "It's a a ____.|way",
  "It's a i ____.|dea", "It's a i ____.|ce",
]);

describe('B2: generated letter blanks accept their own key and word', () => {
  it('accepts every generated blank key and word (excluding origin/main exceptions)', { meta: { guards: ['R271.6'] }, timeout: 60_000 }, () => {
    const failures: string[] = [];
    for (const c of buildCases()) {
      const id = `${c.sentence}|${c.key}|${c.clue}`;
      const k = runReply(c, c.key);
      if (!k.resolved) {
        if (!isMainUnresolved(c)) failures.push(`UNRESOLVED ${id}`);
        continue;
      }
      if (!k.ok) failures.push(`KEY ${id}`);
      if (MAIN_WORD_REFUSED.has(`${c.sentence}|${c.key}`)) continue;
      if (!runReply(c, c.word).ok) failures.push(`WORD ${id}`);
    }
    expect(failures.length, `${failures.length} failures:\n${failures.slice(0, 25).join('\n')}`).toBe(0);
  });
});
