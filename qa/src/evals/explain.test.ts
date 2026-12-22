import { describe, expect, it } from 'vitest';
import { checkExplain, sentencesOf } from './explain';

const ITEM = { question: '19 - 7 = ___', student: '11', correct: '12' };
const GOOD_ZH = '你先看 19 和 7。从 19 里拿走 7 个。我们一个一个往回数。19 - 7 = 12。答案是 12，你真棒！';
const ok = (over: Record<string, unknown> = {}) => ({ i: 0, explain_zh: '你写的 11 很接近啦。19 个糖拿走 7 个。我们一个一个往回数。19 - 7 = 12。所以答案是 12，加油！', hint_zh: '从 19 往回数 7 个，停在几？', ...over });
const reply = (...items: object[]) => JSON.stringify({ items });
const checks = (raw: string, items = [ITEM]) => checkExplain({ subject: 'math', items }, raw).findings.map((f) => f.check);

describe('sentencesOf', () => {
  it('splits on Chinese and English sentence ends', () => {
    expect(sentencesOf('一。二！三？four. five')).toEqual(['一', '二', '三', 'four', 'five']);
  });
});

describe('checkExplain: the deterministic checks of the explanations for one sheet (T53)', () => {
  it('a short, step-by-step explanation that ends with the answer has no findings', () => {
    expect(checks(reply(ok()))).toEqual([]);
  });

  it('a reply that is not JSON is one finding', () => {
    expect(checks('oops')).toEqual(['unparsed']);
  });

  it('an item with no explanation is a finding', () => {
    expect(checks(reply(ok()), [ITEM, { question: '8 + 5 = ___', student: '', correct: '13' }])).toEqual(['missing']);
  });

  it('3–6 sentences', () => {
    expect(checks(reply(ok({ explain_zh: '你写的 11 很接近啦。答案是 12。' })))).toEqual(['sentences']);
    expect(checks(reply(ok({ explain_zh: `${'我们数一数。'.repeat(6)}19 - 7 = 12。答案是 12。` })))).toEqual(['sentences']);
  });

  it('short sentences: one over 30 characters is a finding', () => {
    expect(checks(reply(ok({ explain_zh: `你写的 11 很接近啦。${'一'.repeat(31)}。19 - 7 = 12。答案是 12。` })))).toEqual(['long-sentence']);
  });

  it('every calculation in the explanation and the hint is checked by the calculator', () => {
    expect(checks(reply(ok({ explain_zh: '你写的 11 很接近啦。19 个糖拿走 7 个。19 - 7 = 11。所以答案是 12，加油！' })))).toEqual(['equation']);
    expect(checks(reply(ok({ hint_zh: '19 - 9 = 11，再想想？' })))).toEqual(['equation']);
  });

  it('step by step: the answer is not in the first sentence, and the explanation does end with it', () => {
    expect(checks(reply(ok({ explain_zh: GOOD_ZH.replace('你先看 19 和 7', '答案是 12') })))).toEqual(['answer-first']);
    expect(checks(reply(ok({ explain_zh: '你写的 11 很接近啦。19 个糖拿走 7 个。我们一个一个往回数。数到最后就对了，加油！' })))).toEqual(['no-answer']);
  });

  it('the hint never gives the answer', () => {
    expect(checks(reply(ok({ hint_zh: '答案是 12 哦。' })))).toEqual(['hint-answer']);
  });

  it('an answer that is also in the question does not count as given first', () => {
    const same = { question: '12 - 0 = ___', student: '', correct: '12' };
    expect(checks(reply(ok({ explain_zh: '12 拿走 0 个。还是 12 个。12 - 0 = 12。答案是 12，你真棒！', hint_zh: '拿走 0 个，少了吗？' })), [same])).toEqual([]);
  });

  it('● dots drawn as picture help do not make a sentence long', () => {
    expect(checks(reply(ok({ explain_zh: '你写的 11 很接近啦。我们画 ● 来数：Terry 有 ●●●●●●●●●●●● 12 个糖，拿走 7 个。19 - 7 = 12。答案是 12。' })))).toEqual([]);
  });

  it('an answer that is a formula counts however it is spaced (16+4=20 is "16 + 4 = 20")', () => {
    const step = { question: '列式', student: '16-4=12', correct: '16+4=20', part: '算式' };
    expect(checks(reply(ok({ explain_zh: '你会列式，真棒。要把两个数合起来。所以用加法。算式是 16 + 4 = 20。', hint_zh: '合起来用加还是减？' })), [step])).toEqual([]);
  });

  it('a formula step may end with the formula or with its result', () => {
    const step = { question: 'Linda 摘了几个？列式', student: '15+9=24', correct: '15-9=6', part: '算式' };
    const zh = '少 9 个，就是拿走 9 个。15 - 9 = 6，Linda 摘了 6 个。所以 Linda 摘了 6 个桃子。你一步一步来，真棒！';
    expect(checks(reply(ok({ explain_zh: zh, hint_zh: '少几个用加还是减？' })), [step])).toEqual([]);
  });

  it('T57 X3-11: naming 凑十 without a step through ten is a finding', () => {
    const item = { question: '8 + 5 = ___', student: '12', correct: '13' };
    const bare = '先凑十。我们从 8 一个一个往后数。数到 13。答案是 13。';
    const steps = '把 5 分成 2 和 3。8 + 2 = 10。10 + 3 = 13。答案是 13。';
    expect(checks(reply(ok({ explain_zh: bare, hint_zh: '' })), [item])).toContain('make-ten');
    expect(checks(reply(ok({ explain_zh: steps, hint_zh: '' })), [item])).not.toContain('make-ten');
  });

  it('T53d: a calculation that crosses ten is explained through 10 (凑十 / 破十), not by counting', { meta: { guards: ['R32.2'] } }, () => {
    const item = { question: '10 ○ 5 + 6', student: '>', correct: '<' };
    const counting = '我们先算右边的 5 + 6。先摆 5 个●，再添 6 个●，数一数一共 11 个●。所以 5 + 6 = 11。10 比 11 小，填 <。你真棒！';
    const makeTen = '我们先算右边的 5 + 6。把 5 分成 1 和 4，4 + 6 = 10。10 + 1 = 11。10 比 11 小，填 <。你真棒！';
    expect(checks(reply(ok({ explain_zh: counting, hint_zh: '6 再要几个就凑成十？' })), [item])).toEqual(['make-ten']);
    expect(checks(reply(ok({ explain_zh: makeTen, hint_zh: '6 再要几个就凑成十？' })), [item])).toEqual([]);
  });

  it('T53d: a missing number and a subtraction that cross ten count too; no crossing or no formula is left alone', () => {
    const blank = { question: '11 - (        ) = 3', student: '9', correct: '8' };
    const reverse = '你写 9，很认真。11 减掉一个数剩下 3。反过来想：11 - 3 = 8。检查一下：11 - 8 = 3。所以填 8，你真棒！';
    const viaTen = '你写 9，很认真。11 先减 1 是 10。10 再减 7 是 3：10 - 7 = 3。一共减了 1 + 7 = 8。所以填 8，你真棒！';
    expect(checks(reply(ok({ explain_zh: reverse, hint_zh: '11 先到 10 要减几？' })), [blank])).toEqual(['make-ten']);
    expect(checks(reply(ok({ explain_zh: viaTen, hint_zh: '11 先到 10 要减几？' })), [blank])).toEqual([]);
    const breakTen = { question: '16 - 8 ○ 9', student: '>', correct: '<' };
    expect(checks(reply(ok({ explain_zh: '先算 16 - 8。从 16 里拿走 8，还剩 8。8 比 9 小。所以填 <，加油！', hint_zh: '16 分成 10 和几？' })), [breakTen])).toEqual(['make-ten']);
    const small = { question: '3 + 4 = ___', student: '6', correct: '7' };
    expect(checks(reply(ok({ explain_zh: '先摆 3 个●。再添 4 个●。数一数，3 + 4 = 7。答案是 7，你真棒！', hint_zh: '再添 4 个是几个？' })), [small])).toEqual([]);
    const words = { question: '车上有8人，上来5人，又下去3人，现在有几人？', student: '9', correct: '10' };
    expect(checks(reply(ok({ explain_zh: '上来 5 人：8 + 5 = 13。下去 3 人：13 - 3 = 10。现在有 10 人。你真棒！', hint_zh: '先算上来后有几人？' })), [words])).toEqual([]);
  });
});
