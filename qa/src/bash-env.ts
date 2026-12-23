// Pure: what one command has assigned so far, read segment by segment (T109 G2). Each segment yields its views: as
// written, then with known values filled in. The written view is always kept, so filling in can only add a refusal.
import { expand, expandTilde, isLiteral, LIMIT, PATTERN, uncommented, type Env } from './bash-vars';
import { spend } from './bash-memo';
import { tokenize, withoutGroupEnd } from './shell';

export type Vars = { env: Env; stack: readonly Env[]; block: number; home: string };
export type Views = { texts: string[]; over: boolean; next: Vars };

export const startVars = (home: string): Vars => ({ env: { HOME: [home] }, stack: [], block: 0, home });

const WORD = /(?:'[^']*'|"(?:[^"\\]|\\[\s\S])*"|\\[\s\S]|\$\((?:[^()]|\([^()]*\))*\)|`[^`]*`|[^\s'"\\`$]|\$)+/g;
const words = (text: string): string[] => text.match(WORD) ?? [];
const KEYWORDS = /^([\s({]*)(?:(?:do|then|else|elif|if|while|until|!)\s+)+/;
// `timeout [options] DURATION cmd` runs cmd. The segment as written is still judged, so this only adds a reading.
// The lookahead keeps the first run whole: giving part of a run of `(` back to the path only repeats the same reading.
const TIMEOUT = /^([\s({]*(?![\s({])(?:(?:sudo|env|nohup|nice|command|exec|time|xargs|!|[A-Za-z_]\w*=\S*)\s+)*)(?:\S*\/)?g?timeout\s+(?:(?:-[sk]|--signal|--kill-after)\s+\S+\s+|-\S+\s+)*\S+\s+/;
const ASSIGN = /^([A-Za-z_]\w*)(\+?)=([\s\S]*)$/;
const DECLARE = new Set(['export', 'declare', 'typeset', 'local', 'readonly']);

// The values a word can stand for. Unknown (undefined) when anything in it is still to be substituted.
const values = (word: string, env: Env): string[] | undefined => {
  const { texts, over } = expand(word, env);
  if (over) return [];
  return texts.every(isLiteral) ? texts.map(t => tokenize(t).join(' ')) : undefined;
};
// The variables are copied to change one and each open subshell keeps them, so a copy costs as much as they are many.
const charged = <C extends Env | readonly Env[]>(copied: C): C => {
  spend(Math.ceil(Object.keys(copied).length / 8));
  return copied;
};
const without = (env: Env, name: string): Env => (Object.hasOwn(env, name)
  ? Object.fromEntries(Object.entries(charged(env)).filter(([k]) => k !== name)) : env);
const joined = (one: readonly string[], other: readonly string[]) => {
  const all = [...new Set([...one, ...other])];
  return !one.length || !other.length || all.length > LIMIT ? [] : all;
};
/** Where either may hold: after a command that may not have run. An empty list stays too large to follow. */
export const either = (now: Env, before: Env): Env => (now === before ? now : Object.entries(charged(before))
  .reduce<Env>((env, [name, values]) => (env[name] === values ? env : { ...charged(env), [name]: joined(env[name] ?? values, values) }), now));
// Inside a loop or an `if` the assignment may not happen, so what was known before stays possible.
const bind = (vars: Vars, name: string, found: readonly string[] | undefined, replace = false): Vars => {
  const before = vars.env[name];
  const keep = vars.block > 0 && !replace ? before : undefined;
  if (!found) return keep ? vars : { ...vars, env: without(vars.env, name) };
  const all = [...new Set([...(keep ?? []), ...found])];
  const over = !found.length || keep?.length === 0 || all.length > LIMIT;
  return { ...vars, env: { ...charged(vars.env), [name]: over ? [] : all } };
};

const assign = (vars: Vars, word: string): Vars => {
  const m = word.match(ASSIGN);
  return m ? bind(vars, m[1], m[2] ? undefined : values(m[3], vars.env)) : vars;
};
// Unquoted items split on spaces, and a glob or brace among them names files.
const itemsOf = (word: string, found: readonly string[]) => {
  if (/['"]/.test(word)) return found;
  const files = (v: string) => /[*?[]/.test(v) || (v.includes('{') && !word.includes('$'));
  return found.flatMap(v => v.split(/\s+/)).map(v => (files(v) ? PATTERN + v : v));
};
const loop = (vars: Vars, [name, keyword, ...list]: string[]): Vars => {
  if (keyword !== 'in') return bind(vars, name ?? '', undefined);
  const found = list.map(word => values(word, vars.env));
  if (found.some(f => f?.length === 0)) return bind(vars, name, [], true);
  // An unknown item stays covered by the view as written.
  const items = found.flatMap((f, i) => (f ? itemsOf(list[i], f) : []));
  return bind(vars, name, items.length ? items : undefined, true);
};
const bare = (raw: string) => raw.replace(/'[^']*'|"(?:[^"\\]|\\.)*"|\\.|\$\([^()]*\)|\(\)/g, '');
// `( … )` is a subshell: what it assigns is gone after it.
export const opened = (raw: string) => (raw.match(/^[\s({]*/)?.[0].match(/\(/g) ?? []).length;
export const closed = (raw: string) => (bare(raw).match(/\)/g) ?? []).length;
// Drops the last `count` closers, each with the space after it, when the text ends in that many.
const withoutClosers = (text: string, count: number) => {
  let end = text.length;
  for (let dropped = 0; dropped < count; dropped++) {
    let at = end;
    while (at > 0 && /\s/.test(text[at - 1]!)) at--;
    if (text[at - 1] !== ')') return text;
    end = at - 1;
  }
  return text.slice(0, end);
};
// The words of a segment without the group around it. `${X}`, `{a,b}` and `$( )` keep their closers.
const unwrapped = (text: string) => {
  const body = withoutGroupEnd(uncommented(text).replace(/^[\s({]+/, ''));
  return words(withoutClosers(body, closed(body)));
};
const update = (vars: Vars, text: string): Vars => {
  const [first = '', ...rest] = unwrapped(text);
  if (first === 'for') return loop(vars, rest);
  if (first === 'unset' || first === 'read') return rest.reduce((v, name) => bind(v, name, undefined), vars);
  if (DECLARE.has(first)) return rest.reduce(assign, vars);
  return [first, ...rest].every(w => ASSIGN.test(w)) ? [first, ...rest].reduce(assign, vars) : vars;
};

const enter = (vars: Vars, n: number): Vars =>
  (n ? { ...vars, stack: [...charged(vars.stack), ...Array<Env>(n).fill(vars.env)] } : vars);
const leave = (vars: Vars, n: number): Vars => {
  const k = Math.min(n, vars.stack.length);
  return k ? { ...vars, env: vars.stack[vars.stack.length - k], stack: charged(vars.stack).slice(0, -k) } : vars;
};
const depth = (vars: Vars, raw: string): Vars => {
  const opens = (raw.match(/^[\s({]*(?:do|then|else)(?=\s|$)/g) ?? []).length;
  const closes = /^[\s)}]*(done|fi)(?=[\s;)<>]|$)/.test(raw) ? 1 : 0;
  return { ...vars, block: Math.max(0, vars.block + opens - closes) };
};

// `~` and an untouched $HOME are one folder, so both are filled in even in the text "as written".
const atHome = (vars: Vars, raw: string) => {
  const tilde = expandTilde(raw, vars.home);
  if (vars.env.HOME?.join() !== vars.home) return tilde;
  return expand(tilde, { HOME: [vars.home] }).texts[0] ?? tilde;
};

// Without one of these a segment changes no variable, and they need not be copied to find that out.
const MAY_ASSIGN = /=|\b(?:for|unset|read|export|declare|typeset|local|readonly)\b/;

// $PWD is filled in for this segment only, unless the command assigned PWD itself.
const assigned = (vars: Vars, text: string, pwd: readonly string[]): Vars => {
  if (!MAY_ASSIGN.test(text)) return vars;
  const next = update({ ...vars, env: { PWD: pwd, ...charged(vars.env) } }, text);
  return next.env.PWD === pwd ? { ...next, env: without(next.env, 'PWD') } : next;
};

/**
 * `persists` is false in a pipeline, whose commands each run in their own subshell. `pwd` lists the folders the segment
 * may run in, where those are known.
 */
export const readVars = (vars: Vars, raw: string, persists: boolean, pwd: readonly string[] = []): Views => {
  const written = atHome(vars, raw);
  const stripped = written.replace(KEYWORDS, '$1').replace(TIMEOUT, '$1');
  const inner = depth(enter(vars, opened(raw)), raw);
  const known = pwd.length && stripped.includes('PWD') ? { PWD: pwd, ...charged(inner.env) } : inner.env;
  const { texts, over } = expand(stripped, known);
  const after = !persists ? inner : pwd.length ? assigned(inner, stripped, pwd) : update(inner, stripped);
  const next = leave(after, closed(raw));
  return { texts: [...new Set([written, ...(over ? [stripped] : texts)])], over, next };
};
