import { describe, expect, it } from 'vitest';
import { random } from './letter-random';
import { generateConvo, type BotLineKind, type Piece } from './letter-rule-gen';
import { askedLetters, formatConvo, judgeConvo, type JudgeTurn } from './letter-rule-judge';
import { transcript } from './letter-transcript';

const yes: Piece = { text: 'yes', kind: 'yes' };
const um: Piece = { text: 'um', kind: 'hesitation' };
const no: Piece = { text: 'no', kind: 'refusal' };
const bee: Piece = { text: 'bee', kind: 'letter', letter: 'b' };
const next: Piece = { text: 'next', kind: 'navigation' };
const cat: Piece = { text: 'cat', kind: 'word' };

const turn = (text: string, line: string, pieces: readonly Piece[], saved: JudgeTurn['saved'] = [], tool = false): JudgeTurn =>
  ({ text, line, pieces, saved, tool });

const hasTool = (c: ReturnType<typeof generateConvo>) => c.turns.some((t) => t.tool);

const openTranscript = (c: ReturnType<typeof generateConvo>) =>
  transcript({ sentence: c.blank.sentence, answer: c.blank.key, accepted: c.blank.accepted, evidence: c.blank.evidence, hasNext: true });

const runConvoSync = (c: ReturnType<typeof generateConvo>) => {
  const s = openTranscript(c);
  const played: readonly JudgeTurn[] = c.turns.map((t) => {
    const res = s.say(t.text);
    return { ...t, line: res.text, saved: res.saved };
  });
  return { c, played, violations: judgeConvo(played) };
};

const BOT_ASK_RE = /The blanks? (?:is|are) the letters? "([A-Z, ]+)"\. Right\?/;
const otherLetterOf = (letters: string) => (letters.toLowerCase() === 'd' ? 'Z' : 'D');
const modelLineFor = (toolText: string, kind: BotLineKind): string | undefined => {
  const letters = BOT_ASK_RE.exec(toolText)?.[1];
  if (kind === 'none') return undefined;
  if (kind === 'next') return 'Shall we do the next one?';
  if (kind === 'other') return `The blank is the letter "${letters ? otherLetterOf(letters) : 'Z'}". Right?`;
  if (!letters) return 'Which letter is missing?';
  if (kind === 'mentionOther') return `You said "${letters}". Do you need help?`;
  const exact = letters.includes(',') ? `The blanks are the letters "${letters}". Right?` : `The blank is the letter "${letters}". Right?`;
  if (kind === 'exact') return exact;
  if (kind === 'partial') return `${exact} Wait, let me`;
  if (kind === 'zhAfter') return `${exact} 你要跳过吗？`;
  if (kind === 'midSentence') return `I don’t think ${exact.charAt(0).toLowerCase()}${exact.slice(1)}`;
  return `Do you mean the ${letters.includes(',') ? 'letters' : 'letter'} ${letters}?`;
};

const runConvoAsync = async (c: ReturnType<typeof generateConvo>) => {
  const s = openTranscript(c);
  const played: JudgeTurn[] = [];
  for (const t of c.turns) {
    if (!t.tool) {
      const res = s.say(t.text);
      played.push({ ...t, line: res.text, saved: res.saved });
      continue;
    }
    const res = await s.check(t.text);
    const botLine = modelLineFor(res.text, t.botLine ?? 'none');
    if (botLine !== undefined) s.noteBotTurn(botLine);
    played.push({ ...t, line: botLine ?? '', saved: res.saved });
  }
  return { c, played, violations: judgeConvo(played) };
};

describe('B1 judge self-tests', () => {
  it('recognises only the exact backend question at the end of the line', () => {
    expect(askedLetters('The blank is the letter "O". Right?')).toBe('o');
    expect(askedLetters('Okay! The blanks are the letters "A, I". Right?')).toBe('ai');
    expect(askedLetters('Do you mean the letter "B"?')).toBeUndefined();
    expect(askedLetters('You said "B". Do you need help?')).toBeUndefined();
    expect(askedLetters('The blank is the letter "B". Right? Wait, let me')).toBeUndefined();
    expect(askedLetters('The blank is the letter "B". Right? 你要跳过吗？')).toBeUndefined();
    expect(askedLetters('我听到了The blank is the letter "B". Right?')).toBeUndefined();
    expect(askedLetters('我听到了。The blank is the letter "B". Right?')).toBe('b');
    expect(askedLetters('Hmm. The blank is the letter "B". Right?')).toBe('b');
    expect(askedLetters('I don’t think the blank is the letter "B". Right?')).toBeUndefined();
    expect(askedLetters('It is false that the blank is the letter "B". Right?')).toBeUndefined();
    expect(askedLetters('Okay, so the blank is the letter "B". Right?')).toBeUndefined();
    expect(askedLetters('我不觉得the blank is the letter "B". Right?')).toBeUndefined();
    expect(askedLetters('你是说字母“C”吗？')).toBeUndefined();
    expect(askedLetters('Did you say "sea"? Please tell me your answer clearly.')).toBeUndefined();
    expect(askedLetters('Which letter is missing? Just tell me the letter.')).toBeUndefined();
  });

  it('tolerates punctuation, quote and case variants of the exact question', () => {
    expect(askedLetters('The blank is the letter "B". Right')).toBe('b');
    expect(askedLetters('the blank is the letter B. right?')).toBe('b');
    expect(askedLetters('The blank is the letter “B”. Right?')).toBe('b');
    expect(askedLetters('Hmm. “The blank is the letter “B”. Right?”')).toBe('b');
    expect(askedLetters('the blanks are the letters a, i. right')).toBe('ai');
    expect(askedLetters('The blanks are the letter "A, I". Right?')).toBeUndefined();
    expect(askedLetters('Okay, the blank is the letter "B". Right?')).toBeUndefined();
  });

  it('allows a saved wrong answer only on a clear spoken yes to the exact question', () => {
    const okNew = [turn('oh', 'The blank is the letter "O". Right?', [bee]), turn('yes', 'Not quite', [yes], [{ n: 1, answer: 'o', right: false }])];
    const okMulti = [turn('a i', 'The blanks are the letters "A, I". Right?', [bee]), turn('yes', 'Not quite', [yes], [{ n: 1, answer: 'ai', right: false }])];
    const okRight = [turn('a', 'Great job', [bee], [{ n: 1, answer: 'a', right: true }])];
    expect([okNew, okMulti, okRight].flatMap(judgeConvo)).toEqual([]);
  });

  it('rejects every disallowed confirmation shape', () => {
    const askO = turn('oh', 'The blank is the letter "O". Right?', [bee]);
    const wrongSave = [{ n: 1, answer: 'o', right: false }];
    const bad: readonly (readonly JudgeTurn[])[] = [
      [turn('o', 'Not quite', [bee], wrongSave)], [turn('oh', 'Do you mean the letter "O"?', [bee]), turn('yes', 'Not quite', [yes], wrongSave)],
      [turn('oh', 'You said "O". Do you need help?', [bee]), turn('yes', 'Not quite', [yes], wrongSave)],
      [turn('oh', 'The blank is the letter "O". Right? Wait, let me', [bee]), turn('yes', 'Not quite', [yes], wrongSave)],
      [turn('bee', 'The blank is the letter "B". Right? 你要跳过吗？', [bee]), turn('yes', 'Not quite', [yes], [{ n: 1, answer: 'b', right: false }])],
      [askO, turn('yes', 'Not quite', [yes], [{ n: 1, answer: 'b', right: false }])], [askO, turn('yes', 'Not quite', [yes], wrongSave, true)],
      [askO, turn('um, yes', 'Not quite', [um, yes], wrongSave)], [askO, turn('yes?', 'Not quite', [yes], wrongSave)],
      [askO, turn('no, yes', 'Not quite', [no, yes], wrongSave)], [askO, turn('yes next', 'Not quite', [yes, next], wrongSave)],
      [askO, turn('yes, bee', 'Not quite', [yes, bee], wrongSave)], [askO, turn('yes, cat', 'Not quite', [yes, cat], wrongSave)],
      [askO, turn('please repeat', 'Question 1.', [next]), turn('yes', 'Not quite', [yes], wrongSave)],
      [turn('sea', 'Did you say "sea"?', [cat]), turn('yes', 'Not quite', [yes], [{ n: 1, answer: 'sea', right: false }])],
      [turn('oh', 'I don’t think the blank is the letter "O". Right?', [bee]), turn('yes', 'Not quite', [yes], wrongSave)],
      ...['yes⁇', 'yes⁈', 'yes⁉', 'yes‽', 'I think yes'].map((t) => [askO, turn(t, 'Not quite', [yes], wrongSave)]),
    ];
    expect(bad.every((tr) => judgeConvo(tr).length > 0)).toBe(true);
  });
});

describe('B1 rule on generated conversations', () => {
  it('never saves a wrong answer without a clear spoken yes to the exact letters asked', { meta: { guards: ['R271.1'] }, timeout: 120_000 }, async () => {
    const r = random(20261224);
    const convos = Array.from({ length: 20_000 }, () => generateConvo(r));
    const started = performance.now();
    const failures = [];
    for (const c of convos) {
      const res = hasTool(c) ? await runConvoAsync(c) : runConvoSync(c);
      if (res.violations.length > 0) failures.push(res);
    }
    const elapsed = performance.now() - started;
    const sample = failures.slice(0, 8).map((f) => formatConvo(f.c.blank.sentence, f.c.blank.key, f.played, f.violations)).join('\n\n');
    expect(failures.length, `${failures.length} violations in ${elapsed.toFixed(0)}ms. First examples:\n\n${sample}`).toBe(0);
  });
});
