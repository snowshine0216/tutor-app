// Hard limits (modules < 200 lines, functions < 20 lines) for the trust-loop bridge modules and their tests.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = import.meta.dirname;
const files = readdirSync(DIR).filter((f) => /^check-.*\.ts$/.test(f));
// Text scan (TypeScript 7 has no JS API); `describe` containers only group tests and are not counted: a function opens at a line ending in `=> {` or `) {` and closes at its matching brace.
const OPENER = /(=>|\)(?:: [^{}]+)?)\s*\{$/;
const stripped = (line: string): string => line.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`[^`]*`|\/\/.*$/g, '');
const delta = (line: string): number => (stripped(line).match(/\{/g)?.length ?? 0) - (stripped(line).match(/\}/g)?.length ?? 0);

const closeLine = (lines: readonly string[], open: number): number => {
  let depth = 0;
  for (let i = open; i < lines.length; i += 1) {
    depth += delta(lines[i]!);
    if (depth <= 0) return i;
  }
  return lines.length - 1;
};

const longFunctions = (f: string): string[] => {
  const lines = readFileSync(join(DIR, f), 'utf8').split('\n');
  return lines.flatMap((line, i) => {
    if (!OPENER.test(line.trimEnd()) || /^\s*(if|for|while|switch|else|try|catch|describe)\b/.test(line)) return [];
    const size = closeLine(lines, i) - i + 1;
    return size > 20 ? [`${f}:${i + 1} (${size} lines)`] : [];
  });
};

describe('bridge hard limits', () => {
  it('keeps every check-*.ts module under 200 lines', { meta: { guards: ['R168.1'] } }, () => {
    const long = files.filter((f) => readFileSync(join(DIR, f), 'utf8').split('\n').length >= 200);
    expect(long).toEqual([]);
  });

  it('keeps every function in check-*.ts at 20 lines or fewer', { meta: { guards: ['R168.2'] } }, () => {
    expect(files.flatMap(longFunctions)).toEqual([]);
  });
});
