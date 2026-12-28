// Pure check for voice-dictation corrections (rule V4, docs/SPEC-today-and-worksheets.md).
const STRIP_RE = /[\s\p{P}]/gu;
const NUMBER_RE = /[0-9零一二两三四五六七八九十百千]+/g;
// Longest-first avoids collapsing a shorter overlap inside the first copy of a 3-6 char repeat.
const REPEAT_RES = [6, 5, 4, 3, 2, 1].map((k) => new RegExp(`(.{${k}})\\1+`, 'gu'));

const strip = (s: string): string => s.replace(STRIP_RE, '');
const numbersOf = (s: string): string => (s.match(NUMBER_RE) ?? []).join(',');

const collapsePass = (s: string): string => REPEAT_RES.reduce((acc, re) => acc.replace(re, '$1'), s);

const collapseRepeats = (s: string): string => {
  let cur = s;
  let next = collapsePass(cur);
  while (next !== cur) {
    cur = next;
    next = collapsePass(cur);
  }
  return cur;
};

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
  const hChars = Array.from(collapseRepeats(h));
  const cChars = Array.from(collapseRepeats(c));
  return withinLength(hChars.length, cChars.length) && withinEdits(hChars, cChars);
};
