import { judgingPage, openJudgingRelay } from './reading-judging-fixture';
import { describe, expect, it } from 'vitest';
import { openDb } from '../store/db';
import { fakeVoice } from '../voice/fake-provider';

const sheet = (questions: readonly (readonly [string, string])[]) => ({
  subject: 'english',
  questions: questions.map(([sentence, answer]) => ({
    kind: 'fill',
    sentence,
    answer,
    options: [],
    meaning: '补全单词',
    prompt: '缺哪个字母？',
  })),
});

const setup = async (questions: readonly (readonly [string, string])[]) => {
  const [db, voice] = [openDb(':memory:'), fakeVoice()];
  const [spoken, focus]: [string[], number[]] = [[], []];
  const relay = await openJudgingRelay(db, voice, judgingPage(sheet(questions)), { autoNext: true, receive: frame => {
    if (frame.type === 'botText') spoken.push(String(frame.text));
    if (frame.type === 'show' && frame.view === 'nextQuestion') focus.push(Number(frame.n));
  } });
  const turn = async (text: string) => {
    const before = spoken.length;
    voice.emit().userText?.(text, true);
    await expect.poll(() => spoken.length).toBeGreaterThan(before);
    return spoken.at(-1);
  };
  return {
    turn, focus,
    attempts: () => db.prepare('SELECT student, is_right FROM attempts').all(),
    close: async () => { await relay.onClose(); db.close(); },
  };
};

describe('T112b part 2: unclear steps and part-by-part on /ws/voice', () => {
  it('moves on with no row after three unclear replies and "yes"', { meta: { guards: ['R310.19'] } }, async () => {
    const s = await setup([['It is a c _ t.', 'a'], ['It is a d _ g.', 'o']]);
    try {
      expect(await s.turn('good')).toBe('Tell me like this: the blank is Z. Which letter goes in the blank?');
      expect(await s.turn('dog')).toBe('可以这样说：空格里填 Z。你觉得空格里填哪个字母？');
      expect(await s.turn('banana')).toBe('没关系，我们先做下一题，好吗？');
      expect(await s.turn('yes')).toMatch(/Question (?:2|two)/i);
      expect(s.focus).toEqual([2]);
      expect(s.attempts()).toEqual([]);
    } finally { await s.close(); }
  });

  it('stops cleanly on the last question after three unclear replies and "yes"', { meta: { guards: ['R310.20'] } }, async () => {
    const s = await setup([['It is a z _ o.', 'o']]);
    try {
      expect(await s.turn('good')).toBe('Tell me like this: the blank is Q. Which letter goes in the blank?');
      expect(await s.turn('dog')).toBe('可以这样说：空格里填 Q。你觉得空格里填哪个字母？');
      expect(await s.turn('banana')).toBe('没关系，我们先做到这里，好吗？');
      expect(await s.turn('yes')).toBe('好的，我们先到这里。想再试的时候告诉我。');
      expect(s.attempts()).toEqual([]);
    } finally { await s.close(); }
  });

  it('handles `h _ _ s e`: "o", "u" right with no row, and "a", "i", "yes" saves one mistake "ai"', { meta: { guards: ['R310.21'] } }, async () => {
    const ok = await setup([['h _ _ s e', 'ou']]);
    try {
      expect(await ok.turn('o')).toBe('And the second one?');
      expect(await ok.turn('u')).toMatch(/Great job, "ou" is right!/);
      expect(ok.attempts()).toEqual([]);
    } finally { await ok.close(); }

    const miss = await setup([['h _ _ s e', 'ou']]);
    try {
      expect(await miss.turn('a')).toBe('And the second one?');
      expect(await miss.turn('i')).toBe('The blanks are the letters "A, I". Right?');
      expect(miss.attempts()).toEqual([]);
      expect(await miss.turn('yes')).toMatch(/Not quite/i);
      expect(miss.attempts()).toEqual([{ student: 'ai', is_right: 0 }]);
    } finally { await miss.close(); }
  });
});
