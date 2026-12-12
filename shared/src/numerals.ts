// Pure conversion of Grade 1 Chinese whole-number notation.
const DIGIT: Record<string, number> = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

export const chineseToNum = (zh: string): number => {
  const [hPart, afterH] = zh.includes('百') ? zh.split('百') : ['', zh];
  const hundreds = zh.includes('百') ? (DIGIT[hPart ?? ''] ?? 1) * 100 : 0;
  const rest = afterH ?? '';
  const [tPart, afterT] = rest.includes('十') ? rest.split('十') : ['', rest];
  const tens = rest.includes('十') ? (tPart === '' ? 1 : (DIGIT[tPart ?? ''] ?? 0)) * 10 : 0;
  const ones = afterT ? (DIGIT[afterT.replace('零', '')] ?? 0) : 0;
  return hundreds + tens + ones;
};

