// Pure audit of the mic handoff (T107 review #15, N13). The page's mic tracks and read-aloud playbacks are recorded in the
// browser (qa/e2e/journeys/mic.ts); these functions judge a recorded log and return one message per violation, [] when clean.
export type Track = { born: number; ended: number | null };
export type Playback = { start: number; end: number | null };
export type Log = { tracks: Track[]; playbacks: Playback[] };
export type Mark = { tracks: number; playbacks: number };

const until = (t: number | null) => t ?? Infinity;
const overlaps = (t: Track, p: Playback) => t.born < until(p.end) && until(t.ended) > p.start;

const unfinished = (ps: Playback[]) => ps.flatMap((p, i) => (p.end === null ? [`playback ${i + 1} never completed or was cancelled`] : []));

const liveDuring = (tracks: Track[], ps: Playback[]) => ps.flatMap((p, i) => tracks
  .filter(t => overlaps(t, p))
  .map(t => `a mic track born at ${t.born} was live during page playback ${i + 1} (${p.start}..${p.end ?? 'open'})`));

// The replacement is the last mic of the step; an earlier one (a connecting mic) is judged by liveDuring instead.
const openedTooEarly = (opened: Track[], ps: Playback[]) => {
  const lastEnd = Math.max(...ps.map(p => until(p.end)));
  return opened.slice(-1).filter(t => t.born < lastEnd).map(t => `the replacement mic opened at ${t.born}, before the last page playback ended (${lastEnd})`);
};

/** Every page playback since `from`: no mic track live at any point of it, and the replacement mic opens after the last one ends. */
export const auditHandoff = (log: Log, from: Mark, generations: number): string[] => {
  const ps = log.playbacks.slice(from.playbacks);
  const opened = log.tracks.slice(from.tracks);
  if (!ps.length) return ['the page did not read the question aloud after the tap'];
  const count = opened.length === generations ? [] : [`mic generations opened in this step: ${opened.length}, expected ${generations}`];
  return [...unfinished(ps), ...liveDuring(log.tracks, ps), ...count, ...openedTooEarly(opened, ps)];
};

const together = (a: Track, b: Track) => a.born < until(b.ended) && b.born < until(a.ended);

/** Over the whole journey: no two mic tracks were ever live together, and `live` of them are live now. */
export const auditOneAtATime = (tracks: Track[], live: number): string[] => {
  const clash = tracks.some((t, i) => tracks.slice(0, i).some(o => together(o, t)));
  const now = tracks.filter(t => t.ended === null).length;
  return [
    ...(clash ? ['two mic tracks were live at once'] : []),
    ...(now === live ? [] : [`${now} live mic tracks, expected ${live}`]),
  ];
};
