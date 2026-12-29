import { chineseToNum } from './numerals';
import { numericText } from './hint-numbers';

// Hint reading keeps 三边, 三下 and a doubtful "one". Question matching needs those quantities as digits,
// while 一共, 一样, 一边 and "one of" stay words.
const SIDE = /[二三四五六七八九十两]+(?=[边下样遍])/g;
const ONE_BY_SIGN = /(?<=[\d+\-−×÷*/=]\s*)\bone\b|\bone\b(?=\s*[+\-−×÷*/=])/gi;

export const questionNumericText = (s: string) => numericText(s)
  .replace(SIDE, word => String(chineseToNum(word)))
  .replace(ONE_BY_SIGN, '1');
