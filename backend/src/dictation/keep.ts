// Pure check for voice-dictation corrections (rule V4, docs/SPEC-today-and-worksheets.md).
const STRIP_RE = /[\s\p{P}]/gu;
const NUMBER_RE = /[0-9零一二两三四五六七八九十百千]+/g;

const strip = (s: string): string => s.replace(STRIP_RE, '');
const numbersOf = (s: string): string => (s.match(NUMBER_RE) ?? []).join(',');

const nextRow = (prev: Int32Array<ArrayBuffer>, a: string, b: readonly string[], rowIdx: number): Int32Array<ArrayBuffer> => {
  const row = new Int32Array(b.length + 1);
  row[0] = rowIdx;
  b.forEach((ch, j) => {
    const cost = a === ch ? 0 : 1;
    row[j + 1] = Math.min(row[j] + 1, prev[j + 1] + 1, prev[j] + cost);
  });
  return row;
};

const editDistance = (a: readonly string[], b: readonly string[]): number => {
  const initial: Int32Array<ArrayBuffer> = Int32Array.from({ length: b.length + 1 }, (_, i) => i);
  const last = a.reduce<Int32Array<ArrayBuffer>>((prev, ch, i) => nextRow(prev, ch, b, i + 1), initial);
  return last[b.length];
};

const withinLength = (heardLen: number, nextLen: number): boolean =>
  Math.abs(nextLen - heardLen) <= Math.max(2, heardLen * 0.1);

const withinEdits = (a: readonly string[], b: readonly string[]): boolean =>
  editDistance(a, b) <= Math.max(2, a.length / 3);

export const keepCorrection = (heard: string, corrected: string): boolean => {
  const h = strip(heard);
  const c = strip(corrected);
  if (!c) return false;
  if (numbersOf(h) !== numbersOf(c)) return false;
  const hChars = Array.from(h);
  const cChars = Array.from(c);
  return withinLength(hChars.length, cChars.length) && withinEdits(hChars, cChars);
};
