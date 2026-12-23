// Pure, quote-aware expansion of $X, ${X}, ${X:?} and a leading ~ in one command segment (T109 G2). Text in single quotes and
// after a backslash is never expanded. A variable that is not in `env` is left as written.
/** The possible literal values of each known variable. An empty list means too large to follow. */
export type Env = Readonly<Record<string, readonly string[]>>;
export type Expanded = { texts: string[]; over: boolean };
export const LIMIT = 128;
export const SIZE = 4096;

type Part = string | { name: string; quoted: boolean; text: string };
const SCAN = /"(?:[^"\\]|\\[\s\S])*"|'[^']*'|\\[\s\S]|\$\{([A-Za-z_]\w*)(?::\?)?\}|\$([A-Za-z_]\w*)|[\s\S]/g;
const INSIDE = /\\[\s\S]|\$\{([A-Za-z_]\w*)(?::\?)?\}|\$([A-Za-z_]\w*)|[\s\S]/g;

const part = ([text, braced, plain]: RegExpMatchArray, quoted: boolean): Part =>
  braced ?? plain ? { name: braced ?? plain, quoted, text } : text;
// Single-quoted and escaped text stays one piece; a double-quoted word is read again for the variables in it.
const scan = (raw: string): Part[] => [...raw.matchAll(SCAN)].flatMap(m =>
  m[0].length > 1 && m[0].startsWith('"')
    ? ['"', ...[...m[0].slice(1, -1).matchAll(INSIDE)].map(inner => part(inner, true)), '"']
    : [part(m, false)]);

// Marks a `for` item that the shell would have expanded to file names, so it stays a pattern even inside quotes.
export const PATTERN = '\u0001';
const bareText = (value: string, special: RegExp) => value.replace(special, '\\$&').replace(/\n/g, ' ');
const render = (value: string, quoted: boolean) => {
  if (value.startsWith(PATTERN)) {
    const open = bareText(value.slice(1), /['"\\$`;&|<>()#]/g);
    return quoted ? `"${open}"` : open;
  }
  return quoted ? value.replace(/["\\$`]/g, '\\$&') : bareText(value, /['"\\$`;&|<>(){}#]/g);
};

const choose = (names: readonly string[], env: Env): Record<string, string>[] =>
  names.reduce<Record<string, string>[]>((picks, name) =>
    picks.length > LIMIT ? picks : picks.flatMap(pick => env[name].map(value => ({ ...pick, [name]: value }))), [{}]);

export const expand = (raw: string, env: Env): Expanded => {
  const parts = scan(raw);
  const names = [...new Set(parts.flatMap(p => (typeof p !== 'string' && env[p.name] ? [p.name] : [])))];
  if (!names.length) return { texts: [raw], over: false };
  const picks = choose(names, env);
  if (!picks.length || picks.length > LIMIT) return { texts: [], over: true };
  const required = parts.flatMap(p => typeof p !== 'string' && p.text.endsWith(':?}') && env[p.name] ? [p.name] : []);
  const texts = picks.filter(pick => required.every(name => pick[name] !== '')).map(pick =>
    parts.map(p => (typeof p === 'string' ? p : p.name in pick ? render(pick[p.name], p.quoted) : p.text)).join(''));
  return texts.some(t => t.length > SIZE) ? { texts: [], over: true } : { texts, over: false };
};

/** True when the text holds nothing the shell would still substitute. */
export const isLiteral = (raw: string) => scan(raw).every(p => typeof p === 'string' && p !== '$' && p !== '`');

const COMMENT = /('[^']*'|"(?:[^"\\]|\\[\s\S])*"|\\[\s\S])|(?<![^\s;])#.*/g;
export const uncommented = (raw: string) => raw.replace(COMMENT, (_, kept?: string) => kept ?? '');

const HOME_TILDE = /'[^']*'|"(?:[^"\\]|\\[\s\S])*"|\\[\s\S]|(?<=(?:^|[\s<>])(?:[A-Za-z_]\w*=)?)~(?=$|[\s/;)<>])/g;
const quoteHome = (home: string) => (/^[\w./-]+$/.test(home) ? home : `'${home.replaceAll("'", `'\\''`)}'`);
// ~otheruser is not matched, so it stays unresolved.
export const expandTilde = (raw: string, home: string) => raw.replace(HOME_TILDE, m => (m === '~' ? quoteHome(home) : m));
