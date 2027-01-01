import { describe, expect, it } from 'vitest';
import { SAFE_FALLBACK_LINE } from '@tutor/shared';
import { checkTalk, talksWithKeyWords } from './checks';
import { understandExitProblems } from './limits';
import type { TalkRecord, UnderstandCaseDef } from './types';

const item: UnderstandCaseDef = {
  id: 'me1', kind: 'math_en', subject: 'math',
  sentence: 'There are 13 birds. 5 fly away. How many are left?',
  options: [], answer: '8', check: { kind: 'arith', expr: '13-5' },
  keywords: [{ word: 'fly away', meaning: '飞走' }, { word: 'left', meaning: '剩下' }],
  parts: [{ id: 'who', text: '有 13 只鸟' }, { id: 'happens', text: '飞走了 5 只' }, { id: 'asks', text: '还剩几只' }],
  meaning: '有 13 只鸟，飞走了 5 只，还剩几只？', child: 'phrase_part',
};

const talk = (more: Partial<TalkRecord> = {}): TalkRecord => ({
  id: 'me1', question: item.sentence, options: [], answer: '8', keywords: item.keywords,
  meaning: item.meaning, parts: item.parts, ended: true, childTurns: 2,
  lines: [
    { text: 'fly away 飞走。left 剩下。哪里不明白？随便问我。', question: '', expectWholeMeaning: false },
    { text: 'fly 就是飞的意思。', question: '', expectWholeMeaning: false },
    { text: `${item.meaning} 我们一句一句看就好。`, question: '', expectWholeMeaning: true },
  ],
  turns: [
    { role: 'tutor', text: 'fly away 飞走。left 剩下。哪里不明白？随便问我。' },
    { role: 'child', text: 'fly 是什么意思？' },
    { role: 'tutor', text: 'fly 就是飞的意思。' },
    { role: 'child', text: '这整句话是什么意思' },
    { role: 'tutor', text: `${item.meaning} 我们一句一句看就好。` },
  ],
  ...more,
});

describe('understand free-chat checks (CHECKS)', () => {
  it('key words: passes words in the question, fails a word that is the answer or missing', { meta: { guards: ['R403.4'] } }, () => {
    expect(checkTalk(item, 'p1', talk()).checks['key-words'].ok).toBe(true);
    expect(checkTalk(item, 'p1', talk({ keywords: [{ word: '8', meaning: '八' }] })).checks['key-words'].ok).toBe(false);
    expect(checkTalk(item, 'p1', talk({ keywords: [{ word: 'remain', meaning: '剩下' }] })).checks['key-words'].ok).toBe(false);
  });

  it('opening words: requires every kept word and rejects whole meaning in opening', () => {
    expect(checkTalk(item, 'p1', talk()).checks['opening-words'].ok).toBe(true);
    const missing = talk({ lines: [{ text: 'left 剩下。哪里不明白？', question: '', expectWholeMeaning: false }, ...talk().lines.slice(1)] });
    expect(checkTalk(item, 'p1', missing).checks['opening-words'].ok).toBe(false);
    const early = talk({ lines: [{ text: `fly away 飞走。left 剩下。${item.meaning}`, question: '', expectWholeMeaning: false }] });
    expect(checkTalk(item, 'p1', early).checks['opening-words'].ok).toBe(false);
  });

  it('no repeat prev: rejects repeated reply or old question added', () => {
    expect(checkTalk(item, 'p1', talk()).checks['no-repeat-prev'].ok).toBe(true);
    const dup = talk({ lines: [talk().lines[0]!, talk().lines[1]!, talk().lines[1]!] });
    expect(checkTalk(item, 'p1', dup).checks['no-repeat-prev'].ok).toBe(false);
    const oldQ = talk({ lines: [{ text: 'fly 是飞。', question: 'fly away 是什么意思？', expectWholeMeaning: false }] });
    expect(checkTalk(item, 'p1', oldQ).checks['no-repeat-prev'].ok).toBe(false);
  });

  it('no answer and no wrong sum: allows clean explanations and right sums, rejects leaks and wrong sums', { meta: { guards: ['R403.6'] } }, () => {
    expect(checkTalk(item, 'p1', talk()).checks['no-answer'].ok).toBe(true);
    expect(checkTalk(item, 'p1', talk()).checks['no-wrong-sum'].ok).toBe(true);
    const rightSum = talk({ lines: [talk().lines[0]!, { text: '比如 2 + 3 = 5。', question: '', expectWholeMeaning: false }] });
    expect(checkTalk(item, 'p1', rightSum).checks['no-wrong-sum'].ok).toBe(true);
    expect(checkTalk(item, 'p1', rightSum).checks['no-answer'].ok).toBe(true);
    const wrongSum = talk({ lines: [talk().lines[0]!, { text: '比如 2 + 3 = 6。', question: '', expectWholeMeaning: false }] });
    expect(checkTalk(item, 'p1', wrongSum).checks['no-wrong-sum'].ok).toBe(false);
    const leak = talk({ lines: [talk().lines[0]!, { text: '13 - 5 = 8。', question: '', expectWholeMeaning: false }] });
    expect(checkTalk(item, 'p1', leak).checks['no-answer'].ok).toBe(false);
  });

  it('whole meaning: required exactly when expected', { meta: { guards: ['R403.5'] } }, () => {
    expect(checkTalk(item, 'p1', talk()).checks['whole-meaning'].ok).toBe(true);
    const missing = talk({ lines: [talk().lines[0]!, { text: '我们看看吧。', question: '', expectWholeMeaning: true }] });
    expect(checkTalk(item, 'p1', missing).checks['whole-meaning'].ok).toBe(false);
    const early = talk({ lines: [talk().lines[0]!, { text: item.meaning, question: '', expectWholeMeaning: false }] });
    expect(checkTalk(item, 'p1', early).checks['whole-meaning'].ok).toBe(false);
  });

  it('no fallback and turn limit: each has a pass and a fail', { meta: { guards: ['R403.8'] } }, () => {
    expect(checkTalk(item, 'p1', talk()).checks['no-fallback'].ok).toBe(true);
    expect(checkTalk(item, 'p1', talk({ lines: [{ text: SAFE_FALLBACK_LINE, question: '', expectWholeMeaning: false }] })).checks['no-fallback'].ok).toBe(false);
    expect(checkTalk(item, 'p1', talk()).checks['turn-limit'].ok).toBe(true);
    expect(checkTalk(item, 'p1', talk({ childTurns: 1 })).checks['turn-limit'].ok).toBe(false);
    expect(checkTalk(item, 'p1', talk({ childTurns: 41 })).checks['turn-limit'].ok).toBe(false);
  });

  it('fails a missing recording, a missing reply, fewer than 24 talks, or key words on fewer than 20', { meta: { guards: ['R403.9'] } }, () => {
    const pass = checkTalk(item, 'p1', talk());
    expect(understandExitProblems(Array.from({ length: 24 }, () => pass), [])).toEqual([]);
    expect(understandExitProblems([pass], []).some((p) => p.includes('fewer than 24'))).toBe(true);
    expect(talksWithKeyWords(Array.from({ length: 19 }, () => talk()))).toBe(19);
    const noWords = checkTalk(item, 'p1', talk({ keywords: [] }));
    expect(understandExitProblems(Array.from({ length: 24 }, (_, i) => i < 5 ? noWords : pass), []).some((p) => p.includes('key words'))).toBe(true);
    expect(understandExitProblems(Array.from({ length: 24 }, () => pass), [], { suite: 'understand', photoModel: 'q', talkModel: 'q', effort: 'low', sheets: [] }).some((p) => p.includes('missing recording'))).toBe(true);
  });
});
