import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../../', import.meta.url));
const SCAN_DIRS = ['shared/src', 'backend/src', 'web/src'] as const;
const FORBIDDEN = /一年级|7\s*岁|七岁|Grade 1|7-year-old|人教版/g;

// Real exceptions outside packs, with their reasons.
const EXCEPTIONS = new Set<string>([]);

const isExcluded = (rel: string): boolean =>
  rel.startsWith('shared/src/grades/')
  || /\.test\./.test(rel)
  || rel.includes('__fixtures__')
  || rel.includes('__snapshots__')
  || EXCEPTIONS.has(rel);

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.(ts|tsx|js|jsx)$/.test(entry.name) ? [full] : [];
  });

const stripComments = (source: string, file: string): string => {
  const plugins: ('typescript' | 'jsx')[] = file.endsWith('x') ? ['typescript', 'jsx'] : ['typescript'];
  const ast = parse(source, { sourceType: 'module', plugins });
  const spans = (ast.comments ?? []).map((c) => [c.start ?? 0, c.end ?? 0] as const).sort((a, b) => a[0] - b[0]);
  return spans.reduce(
    (acc, [start, end]) => ({
      cursor: end,
      chunks: [...acc.chunks, source.slice(acc.cursor, start), ' '.repeat(end - start)],
    }),
    { cursor: 0, chunks: [] as string[] },
  ).chunks.join('') + source.slice(spans.at(-1)?.[1] ?? 0);
};

const findHits = (text: string, rel: string): string[] => {
  const stripped = stripComments(text, rel);
  return stripped.split('\n').flatMap((line, idx) => {
    const matches = line.match(FORBIDDEN);
    return matches ? [`${rel}:${idx + 1}: ${matches.join(', ')}`] : [];
  });
};

describe('grade pack static boundary (PACK)', () => {
  it('PACK: no hardcoded grade, age or textbook outside grade packs, tests and comments', { meta: { guards: ['R364.2'] } }, () => {
    const sample = '// Grade 1 in comment is ok\nconst label = "一年级";\nconst en = `7-year-old`;\n';
    expect(findHits(sample, 'sample.ts')).toEqual([
      'sample.ts:2: 一年级',
      'sample.ts:3: 7-year-old',
    ]);
    expect(findHits('/* 七岁 人教版 */\nexport const x = 1;\n', 'ok.ts')).toEqual([]);

    const hits = SCAN_DIRS.flatMap((dir) => walk(join(root, dir)))
      .map((full) => ({ full, rel: relative(root, full).replace(/\\/g, '/') }))
      .filter(({ rel }) => !isExcluded(rel))
      .flatMap(({ full, rel }) => findHits(readFileSync(full, 'utf8'), rel));
    expect(hits).toEqual([]);
  });
});
