import { describe, expect, it } from 'vitest';
import type { PracticeItem } from '@tutor/shared';
import { checkSheet } from './worksheet-checks';
import { SHEET_CASES, callsOf } from './worksheet-cases';

const progressive = SHEET_CASES[0];
const selection = SHEET_CASES.find((c) => c.kind === 'selection')!;
const q = (level: number, a: number, b: number, knowledgeId: number, op = '+', form = 0): PracticeItem => {
  const ans = op === '+' ? a + b : a - b;
  const q_zh = form % 6 === 0 ? `${a} ${op} ${b} = ?`
    : form % 6 === 1 ? (op === '+' ? `□ + ${b} = ${a + b}` : `${a} - □ = ${a - b}`)
    : form % 6 === 2 ? `小猫有 ${a} 条鱼，${op === '+' ? `又得到 ${b} 条` : `吃掉 ${b} 条`}，现在有几条？`
    : form % 6 === 3 ? `数一数：${a} ${op} ${b} 等于几？`
    : form % 6 === 4 ? `填一填：${a} ${op} ${b} = □`
    : `小兔有 ${a} 个萝卜，${op === '+' ? `妈妈又给 ${b} 个` : `送走 ${b} 个`}，一共还有几个？`;
  const check = form % 6 === 1
    ? { kind: 'arith' as const, expr: op === '+' ? `${a + b}-${b}` : `${a}-${a - b}` }
    : { kind: 'arith' as const, expr: `${a}${op}${b}` };
  const answer = String(form % 6 === 1 ? (op === '+' ? a : b) : ans);
  return { level, knowledgeId, q_zh, q_en: '', answer, choices: [], check, hint_zh: '先看看个位。' };
};
const good = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6].map((level, k) =>
  k % 3 === 1
    ? q(level, 12 + level, level, 2, '-', k)
    : q(level, 3 + (k % 7), 2 + k, 1 + (k % 3), '+', k));

describe('worksheet eval checks (I3, T69)', () => {
  it('a sheet that honours every option has no findings', () => {
    expect(checkSheet(progressive, { items: good, intro: [{ title: '知识点总结', body: '凑十法' }] })).toEqual([]);
  });
  it('flags a wrong count, a missing topic, a flat "progressive" sheet and numbers past the requirement', () => {
    const flat = good.slice(0, 10).map((it) => ({ ...it, level: 3, knowledgeId: 1 }));
    const big = [...flat, q(3, 18, 9, 1), q(3, 19, 8, 1)];
    expect(checkSheet(progressive, { items: flat, intro: [] }).map((f) => f.check)).toEqual(expect.arrayContaining(['count', 'coverage', 'progressive']));
    expect(checkSheet(progressive, { items: big, intro: [] }).map((f) => f.check)).toContain('requirement-range');
  });
  it('flags an introduction or a hint that gives a printed answer', () => {
    const leak = checkSheet(progressive, { items: good, intro: [{ title: '示例讲解', body: `${good[0].q_zh.replace(' = ?', '')} = ${good[0].answer}` }] });
    expect(leak.map((f) => f.check)).toContain('intro-leak');
    const hinted = good.map((it, k) => (k === 0 ? { ...it, hint_zh: `答案是 ${it.answer}` } : it));
    expect(checkSheet(progressive, { items: hinted, intro: [] }).map((f) => f.check)).toContain('hint-answer');
  });
  it('a flat difficulty keeps every level in its band', () => {
    const challenge = SHEET_CASES[1];
    const items = [5, 6, 5, 6, 5, 6, 3].map((level, k) => q(level, 12 + k, 5, 2, '-', k));
    expect(checkSheet(challenge, { items, intro: [] })).toEqual([{ check: 'difficulty', detail: 'q7 level 3 is outside challenge (5–6)' }]);
  });
  it('a dashboard selection practises every selected mistake\'s operation', () => {
    const adds = Array.from({ length: 6 }, (_, k) => q(k + 1, 7, 4 + k, 0, '+', k));
    expect(checkSheet(selection, { items: adds, intro: [] })).toEqual([{ check: 'mistake-focus', detail: 'no subtraction question for "15 - 9 ="' }]);
  });
  it('R94: flags Chinese content, all-options-only sets, and missing requested types on English custom worksheets', { meta: { guards: ['R94.8'] } }, () => {
    const customEn = SHEET_CASES.find((c) => c.id === 'english-custom-diverse-8');
    expect(customEn).toBeDefined();
    const badItems: PracticeItem[] = Array.from({ length: 8 }, (_, k) => ({
      level: Math.min(6, k + 1),
      knowledgeId: k < 4 ? 6 : 7,
      q_zh: '看图片选字母',
      q_en: `Look at the picture 🥟. Choose the missing letter: d __ mplings ${k + 1}`,
      answer: 'u',
      choices: ['u', 'a', 'o'],
      hint_en: '想想饺子',
    }));
    const badChecks = checkSheet(customEn!, { items: badItems, intro: [{ title: '知识点总结', body: '注意拼写' }] }).map((f) => f.check);
    expect(badChecks).toEqual(expect.arrayContaining(['no-chinese', 'diversity', 'requirement-options', 'requirement-types']));

    const goodItems: PracticeItem[] = [
      { level: 1, knowledgeId: 6, q_zh: '', q_en: 'Fill in the blank: I like ___ for breakfast.', answer: 'bread', choices: [], hint_en: 'It is soft and warm.' },
      { level: 1, knowledgeId: 6, q_zh: '', q_en: 'Choose the right word: An ___ is a sweet fruit.', answer: 'orange', choices: ['orange', 'salad', 'car'], hint_en: 'It is round and bright.' },
      { level: 2, knowledgeId: 6, q_zh: '', q_en: 'A: What do you want for lunch?\nB: I want some ___.', answer: 'salad', choices: ['salad', 'robot', 'truck'], hint_en: 'Pick a food word.' },
      { level: 3, knowledgeId: 6, q_zh: '', q_en: 'Write the missing letter: d __ mplings', answer: 'u', choices: [], hint_en: 'Say the word slowly.' },
      { level: 4, knowledgeId: 7, q_zh: '', q_en: 'A: What is your favorite toy?\nB: My favorite toy is my ___.', answer: 'robot', choices: [], hint_en: 'Name one toy.' },
      { level: 5, knowledgeId: 7, q_zh: '', q_en: 'Ben has a red car and a blue plane. He plays with his plane every day.\nWhat toy does Ben play with every day?', answer: 'plane', choices: [], hint_en: 'Read the second sentence.' },
      { level: 5, knowledgeId: 7, q_zh: '', q_en: 'Write the missing letter: c __ r', answer: 'a', choices: [], hint_en: 'Listen to the middle vowel sound.' },
      { level: 6, knowledgeId: 7, q_zh: '', q_en: 'Lily has a doll and a truck. She puts the doll in the truck.\nWhere does Lily put the doll?', answer: 'in the truck', choices: ['in the truck', 'on the bread', 'in the salad'], hint_en: 'Look at the last sentence.' },
    ];
    expect(checkSheet(customEn!, { items: goodItems, intro: [{ title: 'Key Points', body: 'Food and toys vocabulary.' }] })).toEqual([]);
  });
});

describe('callsOf (T69 budget estimate)', () => {
  it('counts a batch of six per topic and doubles it for the retry', () => {
    const byId = Object.fromEntries(SHEET_CASES.map((c) => [c.id, callsOf(c)]));
    expect(byId).toMatchObject({ 'three-topics-progressive-12': 6, 'challenge-7': 4, 'english-basic-8': 4, 'english-custom-diverse-8': 4, 'dashboard-two-mistakes': 2 });
  });
  it('T144: a dialogue with a blank counts as a fill-blank question, and a sheet without any blank is still flagged', { meta: { guards: ['R361.4'] } }, () => {
    const sheet = SHEET_CASES.find((c) => c.id === 'english-types-across-2-topics-10')!;
    const en = (q_en: string): PracticeItem => ({ level: 1, q_zh: '', q_en, answer: '', choices: [] });
    const rest = [en('Tom eats lunch at noon. He eats dinner in the evening.\nWhat does Tom eat at noon?'), en('Write the missing letter: h _ m e'), en('A: Hi, Ben!\nB: Hi, Amy!')];
    const types = (items: PracticeItem[]) => checkSheet(sheet, { items }).filter((f) => f.check === 'requirement-types').map((f) => f.detail);
    expect(types([en('A: Where ___ you live?\nB: I live in China.'), ...rest])).toEqual([]);
    expect(types([en('A: Where do you live?\nB: I live in China.'), ...rest])).toEqual(['missing requested types: fill-blank']);
  });
});
