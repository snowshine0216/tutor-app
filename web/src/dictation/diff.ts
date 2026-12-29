// Pure character diff to highlight words corrected by dictation (<mark>).
export type DiffSegment = { text: string; changed: boolean };

const groupSegments = (items: readonly DiffSegment[]): DiffSegment[] =>
  items.reduce<DiffSegment[]>((acc, seg) => {
    if (!seg.text) return acc;
    const prev = acc[acc.length - 1];
    if (prev && prev.changed === seg.changed) {
      return [...acc.slice(0, -1), { text: prev.text + seg.text, changed: prev.changed }];
    }
    return [...acc, seg];
  }, []);

const trimEnds = (a: readonly string[], b: readonly string[]) => {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA -= 1; endB -= 1; }
  return {
    prefix: a.slice(0, start).join(''),
    midA: a.slice(start, endA),
    midB: b.slice(start, endB),
    suffix: a.slice(endA).join(''),
  };
};

const lcsTable = (a: readonly string[], b: readonly string[]): number[][] => {
  const rows = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      rows[i]![j] = a[i] === b[j]
        ? rows[i + 1]![j + 1]! + 1
        : Math.max(rows[i + 1]![j]!, rows[i]![j + 1]!);
    }
  }
  return rows;
};

const walkLcs = (a: readonly string[], b: readonly string[], dp: number[][]): DiffSegment[] => {
  const out: DiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (j < b.length) {
    if (i < a.length && a[i] === b[j]) {
      out.push({ text: b[j]!, changed: false });
      i += 1; j += 1;
    } else if (i < a.length && dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      i += 1;
    } else {
      out.push({ text: b[j]!, changed: true });
      j += 1;
    }
  }
  return out;
};

const diffMiddle = (a: readonly string[], b: readonly string[]): DiffSegment[] => {
  if (!b.length) return [];
  if (!a.length || a.length * b.length > 40_000) return [{ text: b.join(''), changed: true }];
  return walkLcs(a, b, lcsTable(a, b));
};

export const diffChars = (heard: string, fixed: string): DiffSegment[] => {
  if (heard === fixed) return fixed ? [{ text: fixed, changed: false }] : [];
  const { prefix, midA, midB, suffix } = trimEnds([...heard], [...fixed]);
  return groupSegments([
    { text: prefix, changed: false },
    ...diffMiddle(midA, midB),
    { text: suffix, changed: false },
  ]);
};
