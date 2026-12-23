import { isAbsolute, matchesGlob } from 'node:path';
import { once, spend } from './bash-memo';
import { touchesData, hasRun } from './path-rules';
import { resolveTarget } from './paths';
import { parseSegment } from './shell';

// Preserve literal metacharacters through quote removal. Separate redirects even when
// adjacent to a word, without splitting quoted whitespace or treating prose as I/O.
const encode = (c: string) => '%' + c.charCodeAt(0).toString(16);
export const decode = (s: string) => s.replace(/%([\da-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
const protect = (s: string) => s.replace(/[*?{}[\],>]/g, encode);
export const literal = (s: string) => protect(s.replaceAll('%', '%25'));
const syntax = /'[^']*'|"(?:[^"\\]|\\.)*"|\\.|((?:(?<!\S)\d+)?>&\s*(?:\d+|-)(?=$|[\s<>]))|(?:(?<!\S)\d+|&)?>>?\|?/g;
export const operands = (raw: string) => {
  const text = raw.replace(/%/g, '%25').replace(syntax, (word, descriptor?: string) => {
    if (descriptor) return ' ';
    return /^[&\d>]/.test(word) ? ' > ' : protect(word);
  });
  const segment = parseSegment(text);
  const redirects = segment.tokens.filter((_, i, words) => words[i - 1] === '>');
  const args = segment.args.filter((word, i, words) => word !== '>' && words[i - 1] !== '>');
  return { ...segment, raw, args, redirects };
};

export const glob = /[*?[\]]/;
// A match that fails backtracks over every placing of the stars, inside one call that no other charge can see. Extglob
// (`+(…)`, `*(…)`, `?(…)`, `@(…)`, `!(…)`) and brace (`{…}`) groups can split a name or multiply regex work per group.
const placings = (part: string, name: string) => {
  const repeats = part.match(/[+*?@!]\(|\{/g)?.length ?? 0;
  if (repeats) return (repeats + 1) ** Math.max(name.length, repeats);
  const stars = Math.min(part.match(/\*+/g)?.length ?? 0, Math.floor(name.length / 2));
  return Array.from({ length: stars }).reduce<number>((ways, _, i) => (ways * (name.length - i)) / (i + 1), 1);
};
export const matches = (part: string, name: string) => {
  spend(Math.ceil(placings(part, name) / 1000));
  return matchesGlob(name, part.replace(/\[[^\[\]]+\]/g, '?')) || /\[\[/.test(part);
};

// Resolving a path, or walking up its folders, rebuilds it at every component: the length once for each of them.
export const chargePath = (path: string, base = '') => {
  const length = path.length + base.length;
  const components = path.split('/').length + base.split('/').length;
  // A path of hundreds of components takes longer for each unit (bash-linear.growth.test.ts), so it pays twice the rate.
  spend(1 + Math.ceil(length / 20 + (components * length) / (components > 500 ? 500 : 1000)));
};

const unsafe = (word: string, base: string) => {
  const path = decode(word);
  chargePath(path, base);
  // Repeated wrapper words need one filesystem walk per command. Each occurrence still pays the path charge.
  const target = once(JSON.stringify(['target', path, base]), () => resolveTarget(path, decode(base)));
  const paths = [target.logical, target.physical];
  if (target.unresolved || paths.some(touchesData)) return true;
  if (!glob.test(word) && !glob.test(base)) return false;
  return paths.some(p => hasRun(p, ['backend', 'data'], matches));
};

// Expand innermost alternatives first. Bound both nesting and total fan-out.
// Ranges and malformed braces are uncertain, so a write fails closed.
const branches = (word: string, group: RegExpMatchArray) => {
  const choices = group[1].split(',');
  if (choices.length > 128) return undefined;
  if (choices.length > 1) return choices.map(choice => word.replace(group[0], () => choice));
  if (group[1].includes('..')) return undefined;
  return [word.replace(group[0], () => protect(group[0]))];
};

export const alternatives = (word: string, check: (path: string) => boolean) => {
  const pending = [word];
  for (let i = 0; i < 128; i++) {
    const next = pending.pop();
    if (next === undefined) return false;
    const group = next.match(/\{([^{}]*)\}/);
    if (!group) {
      if (/[{}]/.test(next) || check(next)) return true;
      continue;
    }
    const expanded = branches(next, group);
    if (!expanded) return true;
    pending.push(...expanded);
  }
  return true;
};

export const isDataPath = (word: string, cwd = '') =>
  alternatives(word, path => isAbsolute(path) ? unsafe(path, '') : alternatives(cwd, base => unsafe(path, base)));
