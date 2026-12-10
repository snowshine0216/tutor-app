import { describe, it, expect } from 'vitest';
import { isHelpQuestion } from './help';

describe('isHelpQuestion (D29: a question she asks is never an answer)', () => {
  it.each([
    '这题什么意思', '这是什么意思？', '能给我讲讲吗', '你能解释一下吗', 'apple 怎么读', '这个单词怎么念', 'how do you say apple',
    'how does this word pronounce', '树木的树怎么写', '“树”字怎么写呀', 'what does it mean?', 'Can you explain it, please?',
    '为什么是 13', '我不懂', '不知道怎么做', 'shu 怎么拼', 'how to spell cat', '这个字读什么',
  ])('help: %s', (s) => expect(isHelpQuestion(s)).toBe(true));
  it.each(['7', '12', '对的', '是 7', 'apple', 'shù', '>', '8+5=13', '十三', 'cat', '树', '我写的是 12', 'yes', '答：3 支',
    // review 2026-12-10: real answers a 7-year-old gives (English wh-words, 语文 particles / punctuation / 组词)
    'What', 'How', 'Why', 'Spell', '吗', '呢', '？', '?', '不会', '为什么', '是什么'])(
    'answer: %s', (s) => expect(isHelpQuestion(s)).toBe(false));
});
