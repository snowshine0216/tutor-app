// A colon, dash or arrow does not end the sentence: "3 加 2 等于：5" and "makes 5: add 2" stay one calculation.
const SENTENCE_END = /[。．.！？!?；;\n](?!\d)/;
// 第1步 / 第 2 行 numbers a step, question, row or line; every other 第 N is a quantity.
const QTY = /(?<!\d|\d\.)\d+(?!\d|\.\d)|●+/g;
const STEP_LABEL = /^\s*(?:个问题|[步题行列排页])/;
export const qtyAt = (text: string) => [...text.matchAll(QTY)].filter((match) => {
  const at = match.index ?? 0;
  return !/第\s*$/.test(text.slice(0, at)) || !STEP_LABEL.test(text.slice(at + match[0].length));
});
export const sentenceSpan = (text: string, at: number) => {
  const marks = [...text.slice(0, at).matchAll(/[。．.！？!?；;\n](?!\d)/g)];
  const start = marks.length ? (marks.at(-1)?.index ?? -1) + 1 : 0;
  const rest = text.slice(start);
  const end = rest.search(SENTENCE_END);
  return { start, sentence: end < 0 ? rest : rest.slice(0, end), end: end < 0 ? text.length : start + end };
};
export const sentences = (text: string) => text.split(SENTENCE_END).map((part) => part.trim()).filter(Boolean);
