import { numericText } from './hint-numbers';
import { sentenceSpan } from './hint-span';

const QUOTED = /[“"「『《']([^“"”「」『』《》']+)[”"」』》']/g;
const MARKS = /[“”「」『』《》"'＊*（）()［］[\]【】]/g;
const WRITE_READ = /写作|读作|写出|写成|写数|怎么写|怎么读|\b(?:write|read)\b[\s\S]{0,80}\b(?:number|figures|words)\b/i;
const STATES_RESULT = /(?:就是|等于|写作|是|=|\bis\b|\bequals\b|(?:答案|得数|结果|\banswer\b)(?:\s*(?:是|为))?\s*[:：]?)\s*$/i;
const mentions = (text: string, a: string) => [...text.matchAll(/(?<!\d|\d\.|第\s*)\d+(?!\d|\.\d)|●+/g)]
  .filter(([token]) => token === a || (token.startsWith('●') && token.length === Number(a)));

const numberWord = (inner: string) => !/\d|●/.test(inner) && /^\d+$/.test(numericText(inner, true).replace(/\s+/g, ''));
const writeRead = (asked: readonly string[]) => asked.some((question) => WRITE_READ.test(question));

export const stripMarks = (text: string) => text.replace(MARKS, '');

export const maskQuotedQuestionWords = (hint: string, asked: readonly string[], answer: string) =>
  hint.replace(QUOTED, (full, inner: string, at: number) => {
    if (!writeRead(asked) || !numberWord(inner) || inner === answer || !asked.some((q) => q.includes(inner))) return full;
    if (!mentions(numericText(inner, true), answer).length) return full;
    const { sentence } = sentenceSpan(hint, at);
    if (STATES_RESULT.test(hint.slice(0, at)) || mentions(numericText(sentence.replace(full, ' '), true), answer).length) return full;
    return `${full[0]}${'·'.repeat(inner.length)}${full.at(-1)}`;
  });
