// Pure: a small shell reader for the one-way-door guard (review #7, #10). Not a full parser: where it is unsure it
// keeps text visible to the rules rather than hiding it.
import { splitPipelines } from './shell-split';
import { unwrap } from './shell-wrappers';

export type Segment = { raw: string; tokens: string[]; envs: string[]; program: string; args: string[]; viaXargs: boolean };

const HEREDOC = /(?<!<)<<(?!<)-?\s*(['"]?)([A-Za-z_][\w-]*)\1/g;
export const HEREDOC_MARK = /<<__HEREDOC(\d+)__/g;

// The first line at or after `from` that is `word` alone. `from` only grows, so each list of lines is walked once.
const closerFinder = (lines: readonly string[]) => {
  const at = new Map<string, number[]>();
  lines.forEach((line, i) => {
    const word = line.trim();
    if (!at.has(word)) at.set(word, []);
    at.get(word)!.push(i);
  });
  const passed = new Map<string, number>();
  return (word: string, from: number) => {
    const list = at.get(word) ?? [];
    let k = passed.get(word) ?? 0;
    while (k < list.length && list[k]! < from) k++;
    passed.set(word, k);
    return list[k] ?? -1;
  };
};

// One command line with each closed heredoc replaced by its mark, and the line to read after the last body.
const readLine = (lines: readonly string[], i: number, closer: ReturnType<typeof closerFinder>, bodies: string[]) => {
  let line = '';
  let copied = 0;
  let next = i + 1;
  for (const m of [...lines[i]!.matchAll(HEREDOC)]) {
    const end = closer(m[2]!, next);
    if (end < 0) continue;
    bodies.push(lines.slice(next, end).join('\n'));
    line += `${lines[i]!.slice(copied, m.index)}<<__HEREDOC${bodies.length - 1}__`;
    copied = m.index + m[0].length;
    next = end + 1;
  }
  return { line: line + lines[i]!.slice(copied), next };
};

// Bodies are lifted out before quotes are read: prose in a body (apostrophes, ";") is not shell syntax.
export const extractHeredocs = (cmd: string): { text: string; bodies: string[] } => {
  const lines = cmd.split('\n');
  const out: string[] = [];
  const bodies: string[] = [];
  const closer = closerFinder(lines);
  for (let i = 0; i < lines.length;) {
    const read = readLine(lines, i, closer, bodies);
    out.push(read.line);
    i = read.next;
  }
  return { text: out.join('\n'), bodies };
};

export const splitCommand = (text: string): string[][] => splitPipelines(text).map(p => p.segments);

// Words with quotes removed and their content kept, as the program receives them.
export const tokenize = (seg: string): string[] => {
  const tokens: string[] = [];
  let cur = '', quote = '', started = false;
  for (let i = 0; i < seg.length; i++) {
    const c = seg[i];
    if (quote !== "'" && c === '\\' && seg[i + 1] === '\n') { i++; continue; }
    if (quote) {
      if (c === quote) quote = '';
      else cur += c === '\\' && quote === '"' && i + 1 < seg.length ? seg[++i] : c;
      continue;
    }
    if (c === "'" || c === '"') { quote = c; started = true; continue; }
    if (c === '\\' && i + 1 < seg.length) { cur += seg[++i]; started = true; continue; }
    if (/\s/.test(c)) { if (started) tokens.push(cur); cur = ''; started = false; continue; }
    cur += c;
    started = true;
  }
  if (started) tokens.push(cur);
  return tokens;
};

// A regex anchored at the end is retried at every start of a run, so the end of a text is trimmed from the end.
const trimEndOf = (text: string, drop: RegExp) => {
  let end = text.length;
  while (end > 0 && drop.test(text[end - 1]!)) end--;
  return text.slice(0, end);
};
/** The text without a last `}` that stands apart from what is before it: the end of a `{ …; }` group. */
export const withoutGroupEnd = (text: string) => {
  const kept = text.trimEnd();
  return kept.endsWith('}') && /\s/.test(kept.at(-2) ?? '') ? kept.slice(0, -1).trimEnd() : text;
};
/** A short-option cluster such as `-rf` that holds one of `letters`. */
export const shortFlag = (arg: string, letters: RegExp) => /^-[A-Za-z]+$/.test(arg) && letters.test(arg);

const stripParens = (seg: string) => {
  const lead = seg.replace(/^[({\s]+/, '');
  const opens = (lead.match(/\(/g) ?? []).length;
  const closes = (lead.match(/\)/g) ?? []).length;
  return closes > opens ? trimEndOf(lead, /[)}\s]/) : withoutGroupEnd(lead);
};

// Remove leading output redirects from the program view. The raw text and tokens still expose their targets.
const withoutLeadingRedirects = (text: string) => {
  const redirect = /\s*(?:\d+|&)?(?:>&\s*(?:\d+|-)(?=$|[\s<>])|(?:>\||>>?)\s*(?:'[^']*'|"(?:[^"\\]|\\[\s\S])*"|\\[\s\S]|[^\s<>|&'"\\])+)/y;
  let from = 0;
  while (redirect.test(text)) from = redirect.lastIndex;
  return text.slice(from);
};

export const parseSegment = (raw: string): Segment => {
  const text = stripParens(raw);
  const tokens = tokenize(text);
  const command = withoutLeadingRedirects(text);
  const { words, at, envs, viaXargs } = unwrap(command === text ? tokens : tokenize(command), tokenize);
  const program = (words[at] ?? '').split('/').pop() ?? '';
  return { raw, tokens, envs: [...envs], program, args: words.slice(at + 1), viaXargs };
};

const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash']);

const substitutions = (raw: string): string[] => {
  const found: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '`') { const end = raw.indexOf('`', i + 1); if (end > i) { found.push(raw.slice(i + 1, end)); i = end; } continue; }
    if (raw[i] !== '$' || raw[i + 1] !== '(') continue;
    let depth = 1;
    let j = i + 2;
    for (; j < raw.length && depth > 0; j++) { if (raw[j] === '(') depth++; if (raw[j] === ')') depth--; }
    found.push(raw.slice(i + 2, j - 1));
    i = j - 1;
  }
  return found;
};

// `-c`, also inside a cluster such as `-lc`. The command is the first word after it that is not another option.
const dashC = (args: readonly string[]) => {
  const found: string[] = [];
  let next = 0;
  for (let i = 0; i < args.length; i++) {
    if (!shortFlag(args[i]!, /c/)) continue;
    next = Math.max(next, i + 1);
    while (next < args.length && /^[-+]/.test(args[next]!)) next++;
    if (next < args.length) found.push(args[next]!);
  }
  return found;
};

// Commands that run inside this one: $( ), backticks, sh -c '…', eval '…'.
export const nestedCommands = (s: Segment): string[] => {
  const shellArg = SHELLS.has(s.program) ? dashC(s.args) : [];
  const evalArg = s.program === 'eval' ? [s.args.join(' ')] : [];
  return [...substitutions(s.raw), ...shellArg, ...evalArg];
};
