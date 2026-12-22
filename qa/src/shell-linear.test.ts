import { describe, expect, it } from 'vitest';
import { writesCode } from './bash-data';
import { extractHeredocs, parseSegment, shortFlag, tokenize, withoutGroupEnd } from './shell';
import { blankQuoted } from './shell-quotes';

// Each reader here replaced a pattern that was quadratic in the length of a command. On every short text it must give
// what that pattern gave, so no decision changes.
const texts = (parts: readonly string[], length: number): string[] =>
  (length ? texts(parts, length - 1).flatMap(t => ['', ...parts].map(p => t + p)) : ['']);
const all = (parts: readonly string[], length: number) => [...new Set(texts(parts, length))];
const differ = <T>(inputs: readonly string[], old: (t: string) => T, now: (t: string) => T) =>
  inputs.filter(t => JSON.stringify(old(t)) !== JSON.stringify(now(t))).slice(0, 5);

const oldBlank = (raw: string) => raw.replace(/(>\|?\s*)?('[^']*'|"(?:[^"\\$`]|\\.)*")/g, (m, redirect?: string) => (redirect ? m : '""'));
const oldWrites = /\b(shutil\.rmtree|rmtree|os\.remove|os\.unlink|write_text|write_bytes)\b|\b(rm|rmdir|unlink|writeFile|appendFile|rename|copyFile|cp|truncate)(Sync)?\(|\bopen\([^)]*,\s*['"][wa+]/;
const oldStrip = (seg: string) => {
  const lead = seg.replace(/^[({\s]+/, '');
  const unmatched = (lead.match(/\)/g) ?? []).length > (lead.match(/\(/g) ?? []).length;
  return unmatched ? lead.replace(/[)}\s]+$/, '') : lead.replace(/\s+}\s*$/, '');
};
const oldHeredocs = (cmd: string) => {
  const lines = cmd.split('\n');
  const out: string[] = [];
  const bodies: string[] = [];
  for (let i = 0; i < lines.length;) {
    let line = lines[i]!;
    let next = i + 1;
    for (const m of [...line.matchAll(/(?<!<)<<(?!<)-?\s*(['"]?)([A-Za-z_][\w-]*)\1/g)]) {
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

describe('T109 G2: the linear readers read what the patterns read', () => {
  it('empties quoted text and keeps a redirect target', { timeout: 60_000 }, () => {
    const inputs = all(["'", '"', '\\', '$', '>', '|', ' ', 'a', '\n'], 5);
    expect(differ(inputs, oldBlank, blankQuoted)).toEqual([]);
    expect(differ(all(['"', '\\"', "'", '> ', '>| ', '`', 'b '], 5), oldBlank, blankQuoted)).toEqual([]);
  });

  it('drops the brackets around a command', { timeout: 60_000 }, () => {
    const inputs = all(['(', ')', '{', '}', ' ', 'a'], 6);
    expect(differ(inputs, t => t.replace(/\s+}\s*$/, ''), withoutGroupEnd)).toEqual([]);
    expect(differ(inputs, t => tokenize(oldStrip(t)), t => parseSegment(t).tokens)).toEqual([]);
  });

  it('finds heredoc bodies, with the closing word indented or repeated', { timeout: 60_000 }, () => {
    const lines = all(['<<A\n', 'A\n', ' A \n', 'x\n', '<<B ', 'B\n', 'cat <<A <<B\n'], 6);
    expect(differ(lines, oldHeredocs, extractHeredocs)).toEqual([]);
  });

  it('sees code that writes, and short flags', { timeout: 60_000 }, () => {
    const code = all(['open(', ')', ',', ' ', "'", 'w', 'x', 're'], 6);
    expect(differ(code, t => oldWrites.test(t), writesCode)).toEqual([]);
    const flags = all(['-', 'f', 'a', '1', '='], 6);
    expect(differ(flags, t => /^-[a-zA-Z]*f[a-zA-Z]*$/.test(t), t => shortFlag(t, /f/))).toEqual([]);
  });
});
