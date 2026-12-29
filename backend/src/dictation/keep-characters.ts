import type { Hunk } from './keep-align';

const editDistance = (heard: string[], corrected: string[], budget: number): number => {
  if (Math.abs(heard.length - corrected.length) > budget) return budget + 1;
  let prev = Uint32Array.from({ length: corrected.length + 1 }, (_, i) => i);
  let row = new Uint32Array(corrected.length + 1);
  for (let i = 1; i <= heard.length; i += 1) {
    const first = Math.max(1, i - budget);
    const last = Math.min(corrected.length, i + budget);
    row[first - 1] = first === 1 ? i : budget + 1;
    for (let j = first; j <= last; j += 1) {
      const replacement = prev[j - 1] + Number(heard[i - 1] !== corrected[j - 1]);
      row[j] = Math.min(replacement, prev[j] + 1, row[j - 1] + 1);
    }
    row[last + 1] = budget + 1;
    [prev, row] = [row, prev];
  }
  return prev[corrected.length];
};

const characters = (tokens: readonly string[], at: number, count: number): string[] =>
  Array.from(tokens.slice(at, at + count).join(''));

export const changesFitCharacters = (heard: readonly string[], corrected: readonly string[], hunks: readonly Hunk[]): boolean => {
  const length = heard.join('').match(/[^\s\p{P}]/gu)?.length ?? 0;
  let budget = Math.max(1, Math.floor(length / 3));
  // The approved in-sentence stutter exception also applies to the character budget.
  for (const hunk of hunks.filter((part) => part.inserted)) {
    const removed = characters(heard, hunk.heardAt, hunk.deleted);
    const added = characters(corrected, hunk.correctedAt, hunk.inserted);
    budget -= editDistance(removed, added, budget);
    if (budget < 0) return false;
  }
  return true;
};
