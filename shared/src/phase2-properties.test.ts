import { expect, it } from 'vitest';
import { normPinyin, samePinyin, splitPinyin } from './pinyin';
import { spokenDeep, spokenNumbers } from './spoken';
import { evalExpr, truthOf, verifyItem } from './verify';
import { practiceDiversity, requirementIssues } from './practice-diversity';

const seeds = [1, 17, 20261217, 0xffffffff];
const generated = (seed: number, count = 128) => {
  let cursor = seed >>> 0;
  return Array.from({ length: count }, () => {
    cursor = (Math.imul(cursor, 1664525) + 1013904223) >>> 0;
    return cursor;
  });
};
const diagnostic = (seed: number, input: unknown) => `seed=${seed} input=${JSON.stringify(input)}`;
const syllables = [
  ['ma', ['mā', 'má', 'mǎ', 'mà']], ['liu', ['liū', 'liú', 'liǔ', 'liù']],
  ['gui', ['guī', 'guí', 'guǐ', 'guì']], ['hao', ['hāo', 'háo', 'hǎo', 'hào']],
  ['nü', ['nǖ', 'nǘ', 'nǚ', 'nǜ']], ['lüe', ['lüē', 'lüé', 'lüě', 'lüè']],
  ['xue', ['xuē', 'xué', 'xuě', 'xuè']], ['zhong', ['zhōng', 'zhóng', 'zhǒng', 'zhòng']],
] as const;

it('B15 seeded pinyin preserves numbered and diacritic equivalence without losing tone', () => {
  for (const seed of seeds) for (const value of generated(seed)) {
    const [base, marks] = syllables[value % syllables.length]!;
    for (let tone = 1; tone <= 4; tone += 1) {
      const marked = marks[tone - 1]!;
      const numbered = `${base}${tone}`;
      const why = diagnostic(seed, { numbered, marked });
      expect(normPinyin(numbered), why).toBe(marked);
      expect(normPinyin(marked.normalize('NFD')), why).toBe(marked);
      expect(normPinyin(normPinyin(numbered)), why).toBe(marked);
      expect(samePinyin(numbered, marked), why).toBe(true);
      expect(samePinyin(numbered, `${base}${tone % 4 + 1}`), why).toBe(false);
      expect(splitPinyin(numbered)?.tone, why).toBe(tone);
      if (base.includes('ü')) {
        expect(normPinyin(numbered.replace('ü', 'v')), why).toBe(marked);
        expect(normPinyin(numbered.replace('ü', 'u:')), why).toBe(marked);
      }
    }
  }
});

it('B15 seeded speech preserves printed Chinese and nested counters while spelling English', () => {
  const anchors = [[0, 'zero'], [1, 'one'], [9, 'nine'], [10, 'ten'], [11, 'eleven'], [19, 'nineteen'],
    [20, 'twenty'], [21, 'twenty-one'], [38, 'thirty-eight'], [99, 'ninety-nine'], [100, 'one hundred']] as const;
  for (const seed of seeds) for (const value of generated(seed)) {
    const [n, word] = anchors[value % anchors.length]!;
    const line = `There are ${n} cards.`;
    const input = Object.freeze({ counter: n, nested: Object.freeze([line]), chinese: `一共有 ${n} 张卡片` });
    const why = diagnostic(seed, input);
    const expected = `There are ${word} cards.`;
    expect(spokenNumbers(line), why).toBe(expected);
    expect(spokenNumbers(spokenNumbers(line)), why).toBe(expected);
    expect(spokenDeep(input), why).toEqual({ counter: n, nested: [expected], chinese: input.chinese });
    expect(input.nested[0], why).toBe(line);
    expect(spokenNumbers(`It is ${n}:30.`), why).toBe(`It is ${n}:30.`);
  }
});

it('B15 seeded calculator overrides incorrect model verdicts and respects precedence', () => {
  for (const seed of seeds) for (const value of generated(seed)) {
    const a = value % 21, b = (value >>> 5) % 21, c = (value >>> 10) % 6;
    const expr = `${a}＋${b}×${c}`;
    const answer = a + b * c;
    const why = diagnostic(seed, { expr, answer });
    expect(evalExpr(expr), why).toBe(answer);
    expect(evalExpr(`（${a}+${b}）×${c}`), why).toBe((a + b) * c);
    expect(evalExpr(`${a}/0`), why).toBeNull();
    expect(truthOf({ kind: 'compare', left: expr, right: String(answer + 1) }), why).toBe('<');
    const input = Object.freeze({ n: 1, question: expr, student_answer: String(answer + 1), correct_answer: 'model key',
      is_correct: true, check: Object.freeze({ kind: 'arith' as const, expr }) });
    expect(verifyItem(input), why).toMatchObject({ is_correct: false, correct_answer: String(answer), verified: true });
    expect(input.is_correct, why).toBe(true);
    expect(verifyItem({ ...input, student_answer: String(answer), is_correct: false }), why).toMatchObject({ is_correct: true });
  }
});

it('B15 seeded worksheet diversity rejects number swaps and preserves valid variety under permutations', () => {
  for (const seed of seeds) for (const value of generated(seed)) {
    const n = value % 20 + 1;
    const varied = [`${n}+2=?`, `${n + 1}+3=?`, `${n}+□=22`, `${n + 1}+□=23`,
      `小猫有${n}条鱼，又得到4条，一共有几条？`, `小猫有${n + 1}条鱼，又得到6条，一共有几条？`]
      .map((q_zh) => Object.freeze({ q_zh, q_en: '' }));
    const repeated = Array.from({ length: 6 }, (_, k) => ({ q_zh: `第${k + 1}题 ${n + k}+2=?`, q_en: '' }));
    const why = diagnostic(seed, { n, repeated: repeated.map((q) => q.q_zh) });
    expect(practiceDiversity(repeated), why).toContain('同一种题干最多出现 2 次');
    expect(practiceDiversity(Object.freeze(varied)), why).toEqual([]);
    expect(practiceDiversity([...varied].reverse()), why).toEqual([]);
    const english = [{ q_zh: '', q_en: `There are ${n} cards.`, choices: ['one', 'two'] }];
    expect(requirementIssues(english, 'no options at all', 'english'), why).not.toEqual([]);
    expect(requirementIssues([{ ...english[0]!, choices: [] }], 'no options at all', 'english'), why).toEqual([]);
  }
});
