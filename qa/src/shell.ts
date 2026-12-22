// Pure: a small shell reader for the one-way-door guard (review #7, #10). Not a full parser: where it is unsure it
// keeps text visible to the rules rather than hiding it.
export type Segment = { raw: string; tokens: string[]; envs: string[]; program: string; args: string[]; viaXargs: boolean };

const HEREDOC = /(?<!<)<<(?!<)-?\s*(['"]?)([A-Za-z_][\w-]*)\1/g;
export const HEREDOC_MARK = /<<__HEREDOC(\d+)__/g;

// Bodies are lifted out before quotes are read: prose in a body (apostrophes, ";") is not shell syntax.
export const extractHeredocs = (cmd: string): { text: string; bodies: string[] } => {
  const lines = cmd.split('\n');
  const out: string[] = [];
  const bodies: string[] = [];
  let i = 0;
  while (i < lines.length) {
    let line = lines[i];
    let next = i + 1;
    for (const m of [...lines[i].matchAll(HEREDOC)]) {
      const end = lines.findIndex((l, j) => j >= next && l.trim() === m[2]);
      if (end < 0) continue;
      bodies.push(lines.slice(next, end).join('\n'));
      line = line.replace(m[0], `<<__HEREDOC${bodies.length - 1}__`);
      next = end + 1;
    }
    out.push(line);
    i = next;
  }
  return { text: out.join('\n'), bodies };
};

const isSeparatorAmp = (text: string, i: number) => !'<>'.includes(text[i - 1] ?? '') && text[i + 1] !== '>';

// Pipelines are split on && || ; & and newlines; the commands of one pipeline on |. Quotes and $( ) stay whole.
export const splitCommand = (text: string): string[][] => {
  const pipelines: string[][] = [];
  let segs: string[] = [];
  let cur = '';
  let quote = '';
  let depth = 0;
  const endSeg = () => { segs.push(cur.trim()); cur = ''; };
  const endPipe = () => { endSeg(); pipelines.push(segs.filter(Boolean)); segs = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const n = text[i + 1];
    if (c === '\\') { cur += c + (n ?? ''); i++; continue; }
    if (quote) { if (c === quote) quote = ''; cur += c; continue; }
    if (c === "'" || c === '"' || c === '`') { quote = c; cur += c; continue; }
    if (c === '$' && n === '(') { depth++; cur += '$('; i++; continue; }
    if (depth > 0) { if (c === '(') depth++; if (c === ')') depth--; cur += c; continue; }
    if ((c === '&' && n === '&') || (c === '|' && n === '|')) { endPipe(); i++; continue; }
    if (c === '|' && cur.endsWith('>')) { cur += c; continue; } // >| is a redirect (T57)
    if (c === '|') { endSeg(); if (n === '&') i++; continue; }
    if (c === ';' || c === '\n' || (c === '&' && isSeparatorAmp(text, i))) { endPipe(); continue; }
    cur += c;
  }
  endPipe();
  return pipelines.filter((p) => p.length > 0);
};

// Words with quotes removed and their content kept, as the program receives them.
export const tokenize = (seg: string): string[] => {
  const tokens: string[] = [];
  let cur = '';
  let quote = '';
  let started = false;
  for (let i = 0; i < seg.length; i++) {
    const c = seg[i];
    if (quote) {
      if (c === quote) quote = '';
      else if (c === '\\' && quote === '"' && i + 1 < seg.length) cur += seg[++i];
      else cur += c;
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

const WRAPPERS = new Set(['sudo', 'env', 'time', 'nohup', 'command', 'exec', 'nice', 'xargs', '!']);
const ENV_ASSIGN = /^[A-Za-z_]\w*=/;
const stripParens = (seg: string) => {
  const lead = seg.replace(/^[({\s]+/, '');
  const opens = (lead.match(/\(/g) ?? []).length;
  const closes = (lead.match(/\)/g) ?? []).length;
  return closes > opens ? lead.replace(/[)}\s]+$/, '') : lead.replace(/\s+}\s*$/, '');
};

export const parseSegment = (raw: string): Segment => {
  const tokens = tokenize(stripParens(raw));
  const envs: string[] = [];
  let i = 0;
  let viaXargs = false;
  let inWrapper = false;
  while (i < tokens.length) {
    const t = tokens[i];
    if (ENV_ASSIGN.test(t)) { envs.push(t); i++; continue; }
    if (WRAPPERS.has(t)) { viaXargs ||= t === 'xargs'; inWrapper = true; i++; continue; }
    if (inWrapper && t.startsWith('-')) { i++; continue; }
    break;
  }
  return { raw, tokens, envs, program: (tokens[i] ?? '').split('/').pop() ?? '', args: tokens.slice(i + 1), viaXargs };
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
const dashC = (args: readonly string[]) => args.flatMap((a, i) => {
  const command = /^-[A-Za-z]*c[A-Za-z]*$/.test(a) ? args.slice(i + 1).find(next => !/^[-+]/.test(next)) : undefined;
  return command === undefined ? [] : [command];
});

// Commands that run inside this one: $( ), backticks, sh -c '…', eval '…'.
export const nestedCommands = (s: Segment): string[] => {
  const shellArg = SHELLS.has(s.program) ? dashC(s.args) : [];
  const evalArg = s.program === 'eval' ? [s.args.join(' ')] : [];
  return [...substitutions(s.raw), ...shellArg, ...evalArg];
};
