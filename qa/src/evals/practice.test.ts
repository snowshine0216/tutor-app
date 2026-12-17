import { describe, expect, it } from 'vitest';
import { checkPractice, rangeCap, type PracticeSource } from './practice';

const item = (level: number, expr: string, answer: string | number, over: Record<string, unknown> = {}) =>
  ({ level, q_zh: `第${level}题 ${expr} = ___`, q_en: '', answer, check: { kind: 'arith', expr }, choices: [], hint_zh: '先数一数。', ...over });
const GOOD = [item(1, '9+2', 11), item(2, '8+3', 11, { q_zh: '□ + 3 = 14' }), item(3, '7+5', 12, { q_zh: '7 + □ = 19' }), item(4, '9+6', 15, { q_zh: '从9开始，向前走6步，现在到了几？' }), item(5, '8+7', 15, { q_zh: '小猫有8条鱼，又得到7条，一共有几条鱼？' }), item(6, '9+9', 18)];
const TIP = { zh: '凑十法：先凑成 10。', examples: ['9 + 4 → 9 + 1 = 10，10 + 3 = 13'], mistake: '9 + 4 = 12 忘了加 3' };
const reply = (items: unknown[], tip: unknown = TIP) => JSON.stringify({ tip, items });
const SRC: PracticeSource = { subject: 'math', skill: '20以内的进位加法' };
const checks = (raw: string, src = SRC) => checkPractice(src, raw).findings.map((f) => f.check);

describe('checkPractice: the deterministic checks of one practice set (docs/SPEC-qa.md Rule 2, T53)', () => {
  it('a good set has six questions and no findings', () => {
    const r = checkPractice(SRC, reply(GOOD));
    expect(r.items).toHaveLength(6);
    expect(r.findings).toEqual([]);
  });
  it('flags six number-swapped templates even when every answer is correct', () => {
    const repeated = [item(1, '9+2', 11), item(2, '8+3', 11), item(3, '7+5', 12), item(4, '9+6', 15), item(5, '8+7', 15), item(6, '9+9', 18)];
    expect(checks(reply(repeated))).toEqual(['diversity', 'diversity']);
  });

  it('a reply that is not JSON is one finding, not a crash', () => {
    expect(checks('sorry, I cannot')).toEqual(['unparsed']);
  });

  it('counts the questions she gets: fewer than six usable is a finding', () => {
    expect(checks(reply(GOOD.slice(0, 5)))).toEqual(['count']);
  });

  it('P3 review #13: more than six questions in the reply is a finding too (the app shows the first six)', () => {
    const r = checkPractice(SRC, reply([...GOOD, GOOD[0], GOOD[1]].map((x, k) => ({ ...x, level: Math.min(6, k + 1) }))));
    expect(r.findings.filter((f) => f.check === 'count')).toEqual([{ check: 'count', detail: '8 questions in the reply, 6 asked' }]);
  });

  it('D14: a question whose answer key disagrees with the calculator is dropped and named', () => {
    const r = checkPractice(SRC, reply([...GOOD.slice(0, 5), item(6, '9+9', 17)]));
    expect(r.findings.map((f) => f.check).sort()).toEqual(['calculator', 'count']);
    expect(r.findings.find((f) => f.check === 'calculator')?.detail).toMatch(/q6.*17.*18/);
  });

  it('a question that shows a calculation but gives the calculator no check is a finding', () => {
    expect(checks(reply([...GOOD.slice(0, 5), item(6, '', 18, { q_zh: '9 + 9 = ___', check: { kind: 'none' } })]))).toEqual(['unchecked']);
  });

  it('T53c live run: a question with nothing to calculate (a clock, a shape, counting dots) needs no check', () => {
    const clock = item(6, '', '3时', { q_zh: '钟面上分针指着12，时针指着3，现在是几时？', check: { kind: 'none' } });
    expect(checks(reply([...GOOD.slice(0, 5), clock]))).toEqual([]);
  });

  it('T53c live run: a hint that repeats an operand of the question does not give the answer', () => {
    const operand = item(6, '4-2', 2, { q_zh: '□ + 2 = 4', hint_zh: '一共 4 个，去掉 2 个，还剩几个？' });
    expect(checks(reply([...GOOD.slice(0, 5), operand]))).toEqual([]);
  });

  it('levels never go down and stay within 1–6', () => {
    expect(checks(reply([GOOD[0], GOOD[2], GOOD[1], ...GOOD.slice(3)]))).toEqual(['levels']);
    expect(checks(reply([...GOOD.slice(0, 5), item(7, '9+9', 18)]))).toEqual(['levels']);
  });

  it('numbers stay within the range the skill names (20以内 → 20; Grade 1 at most 100)', () => {
    expect(checks(reply([...GOOD.slice(0, 5), item(6, '19+8', 27)]))).toEqual(['range']);
    expect(rangeCap('5以内的加减法')).toBe(5);
    expect(rangeCap('6～10的认识和加减法')).toBe(10);
    expect(rangeCap('100以内的加减法')).toBe(100);
    expect(rangeCap('猜数游戏（按条件找数）')).toBe(100);
  });

  it('skill: most questions of an addition, subtraction or comparison skill use its operation', () => {
    const minus = GOOD.map((x, k) => (k < 3 ? item(x.level, '15-6', 9) : x));
    expect(checks(reply(minus))).toEqual(['skill', 'diversity']);
    expect(checks(reply(GOOD), { subject: 'math', skill: '20以内的退位减法' })).toEqual(['skill']);
  });

  it('no two questions are the same (spaces and punctuation ignored)', () => {
    expect(checks(reply([...GOOD.slice(0, 5), { ...GOOD[4], level: 6 }]))).toEqual(['duplicate']);
  });

  it('the printed tip: missing, or a worked example the calculator rejects, is a finding', () => {
    expect(checks(reply(GOOD, null))).toEqual(['tip']);
    expect(checks(reply(GOOD, { ...TIP, examples: ['9 + 4 = 12'] }))).toEqual(['tip']);
  });

  it('R94: English allows open-ended no-options questions, checks choices when present, and flags Chinese characters', () => {
    const src: PracticeSource = { subject: 'english', skill: 'Food' };
    const variedEn = [
      { level: 1, q_zh: '', q_en: 'Fill in the blank: I like ___ for breakfast.', answer: 'bread', choices: [] },
      { level: 2, q_zh: '', q_en: 'A: What do you want?\nB: I want some ___.', answer: 'salad', choices: ['salad', 'car', 'doll'] },
      { level: 3, q_zh: '', q_en: 'Amy has an orange. She eats it.\nWhat does Amy eat?', answer: 'orange', choices: [] },
      { level: 4, q_zh: '', q_en: 'Write the missing letter: d __ mplings', answer: 'u', choices: [] },
      { level: 5, q_zh: '', q_en: 'A: Do you like bread?\nB: Yes, I ___.', answer: 'do', choices: [] },
      { level: 6, q_zh: '', q_en: 'Which word is a fruit?', answer: 'orange', choices: ['orange', 'truck', 'doll'] },
    ];
    expect(checks(reply(variedEn, { zh: 'Read carefully.', examples: ['I like bread.'], mistake: '' }), src)).toEqual([]);
    const withChinese = variedEn.map((x, k) => (k === 0 ? { ...x, q_zh: '看图填空' } : x));
    expect(checks(reply(withChinese, { zh: 'Read carefully.', examples: [], mistake: '' }), src)).toContain('no-chinese');
    const badChoices = variedEn.map((x, k) => (k === 1 ? { ...x, choices: ['car', 'doll'] } : x));
    expect(checks(reply(badChoices, { zh: 'Read carefully.', examples: [], mistake: '' }), src)).toContain('choices');
    const zh = (choices: string[]) => ({ level: 1, q_zh: '选出正确读音', q_en: '', answer: 'shū', choices });
    const zhSix = (x: object) => [1, 2, 3, 4, 5, 6].map((level) => ({ ...x, level, q_zh: `第${level}题` }));
    expect(checks(reply(zhSix(zh(['sū', 'shū']))), { subject: 'chinese', skill: '声调' })).toContain('choices');
  });

  it('a hint shown after a wrong answer must not give the answer away', () => {
    const r = checkPractice(SRC, reply([...GOOD.slice(0, 5), item(6, '9+9', 18, { hint_zh: '9+9=18，所以是 18。' })]));
    expect(r.findings.map((f) => f.check)).toEqual(['hint-answer']); // the model tried: counted from its reply
    expect(r.items[5]).not.toHaveProperty('hint_zh'); // T53c: the app removes it, so she never sees it
    expect(checks(reply([...GOOD.slice(0, 5), item(6, '9+9', 18, { hint_zh: '先算 9+1=10，再加 8。' })]))).toEqual([]);
    expect(checks(reply([...GOOD.slice(0, 5), item(6, '9+9', 18, { hint_en: '9 + 9 = 18' })]))).toEqual(['hint-answer']);
  });
});


describe('T57 X3-9/X3-10: practice eval reports a misleading check or hint', () => {
  it('drops and reports a question whose displayed sum disagrees with its own check', () => {
    const r = checkPractice(SRC, reply([...GOOD.slice(0, 5), item(6, '9+8', 17, { q_zh: '9 + 9 = ___' })]));
    expect(r.items).toHaveLength(5);
    expect(r.findings.map((f) => f.check).sort()).toEqual(['calculator', 'count']);
    expect(r.findings.find((f) => f.check === 'calculator')?.detail).toMatch(/displayed/);
  });
  it.each(['一共是 ●●●●●。', '答案是五。'])(
    'counts the leaked answer in %s and removes it from the usable item', (hint_zh) => {
      const r = checkPractice(SRC, reply([...GOOD.slice(0, 5), item(6, '2+3', 5, { hint_zh })]));
      expect(r.findings.map((f) => f.check)).toEqual(['hint-answer']);
      expect(r.items[5]).not.toHaveProperty('hint_zh');
    });
});
