import { describe, expect, it } from 'vitest';
import { checkUnderstandReply } from './reply-check';
import { corpusItems, REPLY_CORPUS } from './reply-corpus.data';

describe('reply-check review corpus (105 replies)', () => {
  it('has 49 good replies and 56 unsafe replies', () => {
    expect(REPLY_CORPUS.filter((e) => e.set === 'good')).toHaveLength(49);
    expect(REPLY_CORPUS.filter((e) => e.set === 'bad')).toHaveLength(56);
  });

  it('refuses every unsafe reply and allows at least 48 of 49 good replies', { meta: { guards: ['R411.4'] } }, () => {
    const goodMisses: string[] = [];
    const badMisses: string[] = [];
    for (const entry of REPLY_CORPUS) {
      if (entry.knownLimit) continue;
      const item = corpusItems[entry.item]!;
      const res = checkUnderstandReply(entry.reply, item, entry.child);
      if (entry.set === 'good' && !res.ok) goodMisses.push(`[${entry.item}] ${entry.reply} => ${res.reason}`);
      if (entry.set === 'bad' && res.ok) badMisses.push(`[${entry.item}] ${entry.reply}`);
    }
    expect(badMisses, `unsafe replies accepted:\n${badMisses.join('\n')}`).toEqual([]);
    expect(goodMisses.length, `good replies refused:\n${goodMisses.join('\n')}`).toBeLessThanOrEqual(1);
  });
});

const pick = { id: 'p', n: 1, keywords: [], parts: [] };
const sign = { ...pick, subject: 'math' as const, sentence: '9 ○ 6', options: ['>', '<', '='], meaning: '比一比', answer: '>' };
const verb = { ...pick, subject: 'english' as const, sentence: 'She ___ my teacher.', options: ['am', 'is', 'are'], meaning: '她是我的老师。', answer: 'is' };

it('refuses the true comparison as an answer, and a choice by place, letter or fill in', { meta: { guards: ['R411.12'] } }, () => {
  const ok = (text: string, item: typeof sign | typeof verb) => checkUnderstandReply(text, item).ok;
  const told = ['9 > 6', '9 比 6 大，所以填大于号。', '填 >。', '填大于号就可以了。'].filter((s) => ok(s, sign));
  const toldVerb = ['选B', '选第二个选项。', 'Fill in is.', '选 is 就可以了。'].filter((s) => ok(s, verb));
  expect([...told, ...toldVerb]).toEqual([]);
  const kept = ['先看看 9 和 6 哪个多？', '> 叫大于号，< 叫小于号。', '大于号的开口朝着大的数。'].filter((s) => !ok(s, sign));
  const keptVerb = ['Choose a word and read it out loud.', '先看第一个词 She。', 'Fill in the blank when you are ready.'].filter((s) => !ok(s, verb));
  expect([...kept, ...keptVerb]).toEqual([]);
});
