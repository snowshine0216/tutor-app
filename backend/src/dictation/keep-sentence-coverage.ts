export const sentencesSurvive = (
  length: number, ends: ReadonlySet<number>, changes: readonly (readonly [start: number, count: number])[],
): boolean => {
  const changed = new Uint8Array(length);
  for (const [at, count] of changes) changed.fill(1, at, at + count);
  let start = 0;
  for (const end of [...ends, length]) {
    let edits = 0;
    for (let at = start; at < end; at += 1) edits += changed[at];
    if (edits * 2 > end - start) return false;
    start = end;
  }
  return true;
};
