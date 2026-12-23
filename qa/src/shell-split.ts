// Pure: cuts a command line into pipelines and their commands, keeping what joined each to the one before (T109 G2).
export type Pipeline = { segments: string[]; joined: '' | '&&' | '||'; background: boolean };
type Inside = { quote: string; depth: number };

// The next piece that separates nothing: an escape, quoted text, `$(` or what is inside it.
const opaque = (text: string, i: number, at: Inside): string | undefined => {
  const c = text[i]!;
  if (c === '\\') return c + (text[i + 1] ?? '');
  if (at.quote) { if (c === at.quote) at.quote = ''; return c; }
  if (c === "'" || c === '"' || c === '`') { at.quote = c; return c; }
  if (c === '$' && text[i + 1] === '(') { at.depth++; return '$('; }
  if (at.depth === 0) return undefined;
  if (c === '(') at.depth++;
  if (c === ')') at.depth--;
  return c;
};

const isSeparatorAmp = (text: string, i: number) => !'<>'.includes(text[i - 1] ?? '') && text[i + 1] !== '>';
// `|` and `|&` end a command; everything else here ends the pipeline too. `>|` is a redirect (T57).
const separatorAt = (text: string, i: number, before: string) => {
  const c = text[i]!;
  const two = text.slice(i, i + 2);
  if (two === '&&' || two === '||') return two;
  if (c === '|') return before.endsWith('>') ? undefined : two === '|&' ? two : c;
  return c === ';' || c === '\n' || (c === '&' && isSeparatorAmp(text, i)) ? c : undefined;
};

// A line that is only a comment does not use up the `&&` before it.
const collector = () => {
  const pipelines: Pipeline[] = [];
  let segments: string[] = [];
  let joined: Pipeline['joined'] = '';
  const endSegment = (segment: string) => { if (segment) segments.push(segment); };
  const endPipeline = (by: string) => {
    const comment = segments.every(s => s.startsWith('#'));
    if (segments.length) pipelines.push({ segments, joined: comment ? '' : joined, background: by === '&' });
    if (!comment) joined = '';
    if (by === '&&' || by === '||') joined = by;
    segments = [];
  };
  return { pipelines, endSegment, endPipeline };
};

/** Quotes and `$( )` stay whole. */
export const splitPipelines = (text: string): Pipeline[] => {
  const { pipelines, endSegment, endPipeline } = collector();
  const inside = { quote: '', depth: 0 };
  let cur = '';
  for (let i = 0; i < text.length; i++) {
    if (inside.quote !== "'" && text[i] === '\\' && text[i + 1] === '\n') { i++; continue; }
    const piece = opaque(text, i, inside);
    const by = piece === undefined ? separatorAt(text, i, cur) : undefined;
    if (by === undefined) { cur += piece ?? text[i]; i += (piece?.length ?? 1) - 1; continue; }
    endSegment(cur.trim());
    cur = '';
    if (by !== '|' && by !== '|&') endPipeline(by);
    i += by.length - 1;
  }
  endSegment(cur.trim());
  endPipeline('');
  return pipelines;
};
