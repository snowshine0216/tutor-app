// A colon, dash or arrow does not end the sentence: "3 加 2 等于：5" and "makes 5: add 2" stay one calculation.
const SENTENCE_END = /[。．.！？!?；;\n](?!\d)/;
export const sentenceSpan = (text: string, at: number) => {
  const marks = [...text.slice(0, at).matchAll(/[。．.！？!?；;\n](?!\d)/g)];
  const start = marks.length ? (marks.at(-1)?.index ?? -1) + 1 : 0;
  const rest = text.slice(start);
  const end = rest.search(SENTENCE_END);
  return { start, sentence: end < 0 ? rest : rest.slice(0, end), end: end < 0 ? text.length : start + end };
};
export const nextSentence = (text: string, end: number) => {
  const rest = text.slice(end).replace(/^[。．.！？!?；;\n]+/, '');
  if (!rest) return '';
  const stop = rest.search(SENTENCE_END);
  return (stop < 0 ? rest : rest.slice(0, stop)).trim();
};
export const sentences = (text: string) => text.split(SENTENCE_END).map((part) => part.trim()).filter(Boolean);
