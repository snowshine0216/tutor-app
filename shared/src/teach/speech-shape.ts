// Quoted text is read as data inside the surrounding sentence. Keep its punctuation for callers.
const quoted = /“[^”]+”|‘[^’]+’|"[^"]+"|(?<![a-z])'[^']+'(?![a-z])/gi;
const marks = '.。！？!?';
const encoded = '\u0001\u0002\u0003\u0004\u0005\u0006';
const maskQuotes = (text: string): string =>
  text.replace(quoted, (quote) => quote.replace(/[.。！？!?]/g, (mark) => encoded[marks.indexOf(mark)]!));

export const splitSentences = (text: string): string[] =>
  maskQuotes(text.trim())
    .replace(/(?<=\d)\.(?=\d)/g, '\u0000')
    .split(/[.。！？!?]+/)
    .map((s) => s.replace(/\u0000/g, '.').replace(/[\u0001-\u0006]/g, (mark) => marks[encoded.indexOf(mark)]!).trim())
    .filter(Boolean);

export const countQuestions = (text: string): number => (maskQuotes(text).match(/[?？]/g) ?? []).length;
