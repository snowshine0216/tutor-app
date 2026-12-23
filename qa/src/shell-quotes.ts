// Pure, one pass: empty the quoted text of a command that only carries it (T55b). Read by commands.ts.
// The double-quoted run that starts here, without its closing quote.
const DOUBLE = /"(?:[^"\\$`]|\\.)*/y;
// The quoted runs, left to right, as `'[^']*'|"(…)*"` would find them. A double quote that does not close is not tried
// again from inside: every quote there is escaped and fails at the same place.
const quotedRuns = (text: string) => {
  const runs: [number, number][] = [];
  let failedTo = 0;
  for (let i = 0; i < text.length; i++) {
    let end = text[i] === "'" ? text.indexOf("'", i + 1) : -1;
    if (text[i] === '"' && i >= failedTo) {
      DOUBLE.lastIndex = i;
      DOUBLE.test(text);
      if (text[DOUBLE.lastIndex] === '"') end = DOUBLE.lastIndex;
      else failedTo = DOUBLE.lastIndex;
    }
    if (end < 0) continue;
    runs.push([i, end + 1]);
    i = end;
  }
  return runs;
};
// Whether `>` or `>|` stands right before this place, spaces aside.
const afterRedirect = (text: string, at: number, from: number) => {
  let i = at;
  while (i > from && /\s/.test(text[i - 1]!)) i--;
  if (i > from && text[i - 1] === '|') i--;
  return i > from && text[i - 1] === '>';
};
/** The text with every quoted run emptied, except a redirect target, which names a file. */
export const blankQuoted = (text: string) => {
  const runs = quotedRuns(text);
  const kept = runs.map(([start, end], k) => {
    const from = runs[k - 1]?.[1] ?? 0;
    return text.slice(from, start) + (afterRedirect(text, start, from) ? text.slice(start, end) : '""');
  });
  return kept.join('') + text.slice(runs.at(-1)?.[1] ?? 0);
};
