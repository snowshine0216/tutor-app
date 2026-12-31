import { describe, expect, it } from 'vitest';
import { asksWholeMeaning, ensureWholeMeaning, isDontUnderstand } from './whole-meaning';

const WHOLE_POSITIVES = [
  '这整句话是什么意思', '告诉我整句的意思', '告诉我整句话的意思', '整句话的意思是什么',
  '可以把这道题翻译一下吗', '帮我翻译整句话', '翻译一下这句话', '这句话，是什么意思？',
  '这整句话啥意思', '整道题是什么意思', '整个题目是什么意思', '这道题讲的是什么',
  '请把整句话讲给我听', '整句怎么翻译', '整句话是 什么 意思',
  'show me the whole meaning', 'Can you translate the whole sentence?', 'What does this mean?',
  'What does the entire sentence mean?', 'What does this whole sentence mean?',
  'Tell me what the sentence means',
];
const WHOLE_NEGATIVES = [
  '不要告诉我整句的意思，只讲fly', '别翻译整句话', '不用告诉我这道题的意思',
  "don't tell me the whole meaning", 'do not translate the whole sentence',
];
const DONT_POSITIVES = [
  '我没懂', '我不太懂', '我还是听不懂。', '我不懂诶', '我听不懂英语',
  'I don’t understand.', 'I do not understand.', '我 不 懂',
];

describe('whole meaning detection and inclusion (MEANING)', () => {
  it('recognizes Chinese and English requests for the whole sentence meaning', { meta: { guards: ['R411.3'] } }, () => {
    const positives = [
      '这整句话是什么意思', '整句什么意思', '告诉我整句的意思', '这道题在说什么', 'what does the whole sentence mean',
      '这句话是什么意思', '这句什么意思', '题目什么意思', '题目是什么意思', '把整个意思告诉我',
      '我想知道全部的意思', '整句的意思是什么', '翻译一下这句话',
      'show me the whole meaning', 'tell me the whole meaning', 'what does it all mean',
    ];
    for (const text of positives) expect(asksWholeMeaning(text), text).toBe(true);
    const negatives = [
      '你好', '什么意思', 'digit 什么意思', '为什么呀', '2-digit number 是什么',
      '整句话里 digit 是什么意思', '这句话里的 ones place 什么意思',
    ];
    for (const text of negatives) expect(asksWholeMeaning(text), text).toBe(false);
  });

  it('recognizes 我不懂 phrases and ignores negations or questions naming one thing', () => {
    const positives = [
      '我不懂', '我还是不懂', '还是不懂', '听不懂', '看不懂', '没听懂', '没看懂', '还是不会', '听不明白',
      '老师我不懂', '喵老师，我还是不懂', '老师我听不懂',
      'i dont understand', "I don't understand",
    ];
    for (const text of positives) expect(isDontUnderstand(text), text).toBe(true);
    const negatives = [
      'digit 是什么', '我懂了', '不是不懂', '我不懂 digit', 'ones place 我不懂', "I don't understand digit",
      '老师这个 digit 我不懂', '我不懂老师',
    ];
    for (const text of negatives) expect(isDontUnderstand(text), text).toBe(false);
  });

  it('puts the whole meaning first when the reply lacks it and leaves it alone when present', () => {
    const meaning = '有 13 只鸟，飞走了 5 只，还剩几只？';
    expect(ensureWholeMeaning('就是问你最后还有几只鸟。', meaning)).toBe(`${meaning} 就是问你最后还有几只鸟。`);
    expect(ensureWholeMeaning(`这道题的意思是：${meaning}`, meaning)).toBe(`这道题的意思是：${meaning}`);
  });

  it('matches all 21 review wordings, 啥意思, leading negations, and second 我不懂 variants (B5)', { meta: { guards: ['R411.5'] } }, () => {
    for (const text of WHOLE_POSITIVES) expect(asksWholeMeaning(text), `ASK: ${text}`).toBe(true);
    for (const text of WHOLE_NEGATIVES) expect(asksWholeMeaning(text), `NEG: ${text}`).toBe(false);
    for (const text of DONT_POSITIVES) expect(isDontUnderstand(text), `DONT: ${text}`).toBe(true);
  });
});

it('keeps a question about one English word apart from the whole question', { meta: { guards: ['R411.13'] } }, () => {
  expect(['这道题 left 是什么意思', '这句话里 fly away 啥意思'].filter(asksWholeMeaning)).toEqual([]);
  expect(['这道题是什么意思', 'left 这句是什么意思'].filter((s) => !asksWholeMeaning(s))).toEqual([]);
  expect(isDontUnderstand('还是不太明白')).toBe(true);
});
