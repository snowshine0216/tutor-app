import type { Subject } from './types';

type QuestionText = { q_zh: string; q_en: string };

export const TRANSFER_VARIANTS = ['求移动数量', '求原来相差', '求移动后相差', '求原有数量', '求最后数量', '其他移多补少'] as const;

export const transferVariant = (question: string): string => {
  const text = question.replace(/\s/g, '');
  const q = text.split(/[。？！?，,；]/).findLast(part => /几|多少|相差|howmany|difference/i.test(part)) ?? text;
  if (/(?:原来|原先|起初|originally).*(?:相差|多几|少几|多多少|少多少|difference)/i.test(q)) return '求原来相差';
  if (/(?:原来|原先|起初).*(?:有几|有多少|几[个本支张颗条只块])/i.test(q)) return '求原有数量';
  if (/(?:还|现在|后来|移动后|给.*后).*(?:相差|多几|少几|多多少|少多少)/.test(q) || (/相差|多几|少几/.test(q) && /给|移|拿|送/.test(text))) return '求移动后相差';
  if (/(?:最后|现在|各有|每人|每边).*(?:有几|有多少|多少|几[个本支张颗条只块])/.test(q)) return '求最后数量';
  if (/(?:给|移|拿|送|transfer|give|move).*(?:几|多少|howmany)/i.test(q) || /howmany.*(?:give|move|transfer)/i.test(q)) return '求移动数量';
  return '其他移多补少';
};

export const questionVariant = (skill: string, question: string): string =>
  skill.includes('移多补少') ? transferVariant(question) : '';

const stemOf = (question: string): string => question.normalize('NFKC').toLowerCase()
  .replace(/^\s*(?:第\s*\d+\s*题|q\s*\d+|\d+[.)、])\s*/i, '')
  .replace(/\d+(?:\.\d+)?/g, '#').replace(/[●○]+/g, '●')
  .replace(/[\s\p{P}]/gu, '');

export const practiceDiversity = (items: readonly QuestionText[], skill = '', subject: Subject = 'math'): string[] => {
  if (items.length < 6) return [];
  const mainText = (q: QuestionText) => subject === 'english' ? q.q_en || q.q_zh : q.q_zh || q.q_en;
  const stems = items.map((q) => stemOf(mainText(q)));
  const findings: string[] = [];
  if (stems.some((s) => stems.filter((x) => x === s).length > 2)) findings.push('同一种题干最多出现 2 次');
  if (new Set(stems).size < 3) findings.push('六道题至少使用 3 种题目形式');
  const variants = items.map((q) => transferVariant(mainText(q))).filter((v) => v !== '其他移多补少');
  if (skill.includes('移多补少') && new Set(variants).size < 3) {
    findings.push('移多补少至少练 3 种不同的已知条件或所求量');
  }
  return findings;
};
