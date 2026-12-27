// Quoting an English question is different from asking it. Retain the original punctuation in returned sentences.
const englishQuotePunctuation = (text: string): string =>
  text.replace(/“[^”]+”|‘[^’]+’|"[^"]+"|(?<![a-z])'[^']+'(?![a-z])/gi, (quote) =>
    /[a-z]/i.test(quote) && !/\p{Script=Han}/u.test(quote)
      ? quote.replace(/[?？]/g, (mark) => mark === '?' ? '\u0001' : '\u0002')
      : quote);

export const splitSentences = (text: string): string[] =>
  englishQuotePunctuation(text.trim())
    .replace(/(\d)\.(\d)/g, '$1\u0000$2')
    .split(/[.。！？!?]+/)
    .map((s) => s.replace(/\u0000/g, '.').replace(/\u0001/g, '?').replace(/\u0002/g, '？').trim())
    .filter(Boolean);

export const countQuestions = (text: string): number => (englishQuotePunctuation(text).match(/[?？]/g) ?? []).length;

