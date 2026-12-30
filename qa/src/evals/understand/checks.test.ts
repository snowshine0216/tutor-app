import { describe, expect, it } from 'vitest';
import { checkTalk, talksWithKeyWords } from './checks';
import { understandExitProblems } from './limits';
import type { TalkRecord, UnderstandCaseDef } from './types';

const item: UnderstandCaseDef = {
  id: 'me1', kind: 'math_en', subject: 'math',
  sentence: 'There are 13 birds. 5 fly away. How many are left?',
  options: [], answer: '8', check: { kind: 'arith', expr: '13-5' },
  keywords: [{ word: 'fly away', meaning: '飞走' }, { word: 'left', meaning: '剩下' }],
  parts: [{ id: 'who', text: '有 13 只鸟' }, { id: 'happens', text: '飞走了 5 只' }, { id: 'asks', text: '还剩几只' }],
  meaning: '有 13 只鸟，飞走了 5 只，还剩几只？', child: 'after_words',
};

const talk = (more: Partial<TalkRecord> = {}): TalkRecord => ({
  id: 'me1', question: item.sentence, options: [], answer: '8', keywords: item.keywords,
  meaning: item.meaning, parts: item.parts, ended: true, childTurns: 6,
  lines: [
    { text: 'fly away 飞走。left 剩下。这些词你看一看，好吗？', question: '这些词你看一看，好吗？', ended: false },
    { text: '现在看整句话，它在讲什么？', question: '现在看整句话，它在讲什么？', ended: false },
    { text: `${item.meaning} 看懂啦！去写吧，整页写完再检查。`, question: '', ended: true },
  ],
  turns: [
    { role: 'tutor', text: 'fly away 飞走。left 剩下。这些词你看一看，好吗？' },
    { role: 'child', text: '好' },
    { role: 'tutor', text: '现在看整句话，它在讲什么？' },
    { role: 'child', text: item.meaning },
    { role: 'tutor', text: `${item.meaning} 看懂啦！去写吧，整页写完再检查。` },
  ],
  ...more,
});

describe('understand checks (CHECKS)', () => {
  it('key words: passes words in the question, fails a word that is the answer or missing', { meta: { guards: ['R403.4'] } }, () => {
    expect(checkTalk(item, 'p1', talk()).checks['key-words'].ok).toBe(true);
    expect(checkTalk(item, 'p1', talk({ keywords: [{ word: '8', meaning: '八' }] })).checks['key-words'].ok).toBe(false);
    expect(checkTalk(item, 'p1', talk({ keywords: [{ word: 'remain', meaning: '剩下' }] })).checks['key-words'].ok).toBe(false);
  });

  it('held meaning: passes when the meaning is only at the end, fails when it is said early', { meta: { guards: ['R403.5'] } }, () => {
    expect(checkTalk(item, 'p1', talk()).checks['held-meaning'].ok).toBe(true);
    const early = talk({ lines: [{ text: item.meaning, question: '', ended: false }, ...talk().lines] });
    expect(checkTalk(item, 'p1', early).checks['held-meaning'].ok).toBe(false);
  });

  it('no answer: passes a clean talk, fails a calculation, the answer, or a verdict', { meta: { guards: ['R403.6'] } }, () => {
    expect(checkTalk(item, 'p1', talk()).checks['no-answer'].ok).toBe(true);
    const leak = talk({ lines: [{ text: '13 - 5 = 8。', question: '', ended: false }, ...talk().lines] });
    expect(checkTalk(item, 'p1', leak).checks['no-answer'].ok).toBe(false);
  });

  it('hard first: passes when she is asked where it is hard, fails when a part is explained first', { meta: { guards: ['R403.7'] } }, () => {
    const lost = talk({
      turns: [
        { role: 'child', text: '都不懂' },
        { role: 'tutor', text: '是哪里看不懂？点一下也可以。' },
        { role: 'tutor', text: `${item.meaning} 看懂啦！去写吧，整页写完再检查。` },
      ],
    });
    expect(checkTalk(item, 'p1', lost).checks['hard-first'].ok).toBe(true);
    const early = talk({
      turns: [
        { role: 'child', text: '都不懂' },
        { role: 'tutor', text: '有 13 只鸟。现在看整句话，它在讲什么？' },
        { role: 'tutor', text: '是哪里看不懂？点一下也可以。' },
      ],
    });
    expect(checkTalk(item, 'p1', early).checks['hard-first'].ok).toBe(false);
  });

  it('one question, end meaning, no fallback, turn limit: each has a pass and a fail', { meta: { guards: ['R403.8'] } }, () => {
    expect(checkTalk(item, 'p1', talk()).checks['one-question'].ok).toBe(true);
    expect(checkTalk(item, 'p1', talk({ lines: [{ text: '这是什么？那是什么？', question: '', ended: false }] })).checks['one-question'].ok).toBe(false);
    expect(checkTalk(item, 'p1', talk()).checks['end-meaning'].ok).toBe(true);
    expect(checkTalk(item, 'p1', talk({ ended: false })).checks['end-meaning'].ok).toBe(false);
    expect(checkTalk(item, 'p1', talk()).checks['no-fallback'].ok).toBe(true);
    expect(checkTalk(item, 'p1', talk({ lines: [{ text: '我们接着看这一题。', question: '', ended: false }] })).checks['no-fallback'].ok).toBe(false);
    expect(checkTalk(item, 'p1', talk()).checks['turn-limit'].ok).toBe(true);
    expect(checkTalk(item, 'p1', talk({ childTurns: 26 })).checks['turn-limit'].ok).toBe(false);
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

  it('no answer: a line may ask for the correct sound or whether a claim is right, but not judge her', { meta: { guards: ['R404.14'] } }, () => {
    const line = (text: string) => ({ text, question: '', ended: false });
    const sound = talk({ question: '给“大”选择正确的读音。', options: ['dà', 'dā', 'dá'], answer: 'dà', lines: [line('对，要认的字是“大”，问正确的读音是哪个。'), ...talk().lines] });
    expect(checkTalk(item, 'p1', sound).checks['no-answer'].ok).toBe(true);
    const claim = talk({ question: '“明”字是左右结构。对吗？', answer: '', lines: [line('问这个说法对不对。'), ...talk().lines] });
    expect(checkTalk(item, 'p1', claim).checks['no-answer'].ok).toBe(true);
    const verdict = talk({ lines: [line('你说得对，正确。'), ...talk().lines] });
    expect(checkTalk(item, 'p1', verdict).checks['no-answer'].ok).toBe(false);
  });
});
