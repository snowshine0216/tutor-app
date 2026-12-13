// Live captions for the Talk page: a pure reducer over the relay's JSON events.
// Child ASR deltas are cumulative and may be revised, so each one replaces the open line; tutor text deltas append; final/done close the line.
export type Line = { who: 'child' | 'tutor'; text: string; open: boolean };
export type Captions = { lines: Line[]; turns: number };
export type RelayEvent =
  | { type: 'userText'; text: string; final: boolean }
  | { type: 'botText'; text: string; done: boolean }
  | { type: 'speechStarted' }
  | { type: 'reset' } // F6: a new photo started a new conversation
  | { type: string };

export const MAX_LINES = 8;
export const EMPTY: Captions = { lines: [], turns: 0 };

// Put text into the open line of this speaker, or start a new line.
const write = (lines: Line[], who: Line['who'], text: (prev: string) => string, open: boolean): Line[] => {
  const last = lines.at(-1);
  const keep = last?.who === who && last.open;
  const base = keep ? lines.slice(0, -1) : lines;
  return [...base, { who, text: text(keep ? last.text : ''), open }].slice(-MAX_LINES);
};

const closeTutor = (lines: Line[]): Line[] => {
  const last = lines.at(-1);
  return last?.who === 'tutor' && last.open ? [...lines.slice(0, -1), { ...last, open: false }] : lines;
};

export const captionsReduce = (c: Captions, ev: RelayEvent): Captions => {
  if (ev.type === 'userText' && 'final' in ev) {
    return { ...c, lines: write(closeTutor(c.lines), 'child', (p) => ev.text || p, !ev.final) };
  }
  if (ev.type === 'botText' && 'done' in ev) {
    const lines = write(c.lines, 'tutor', (p) => (ev.done ? ev.text || p : p + ev.text), !ev.done);
    return { lines, turns: c.turns + (ev.done ? 1 : 0) };
  }
  if (ev.type === 'speechStarted') return { ...c, lines: closeTutor(c.lines) };
  if (ev.type === 'reset') return { ...c, lines: [] };
  return c;
};
