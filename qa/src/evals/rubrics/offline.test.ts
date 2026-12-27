import { parse } from '@babel/parser';
import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

const dir = new URL('./', import.meta.url);
const modules = readdirSync(dir).filter((f) => /\.[cm]?ts$/.test(f) && !f.endsWith('.test.ts'));
const programOf = (text: string) => parse(text, {
  sourceType: 'module', plugins: ['typescript'], createImportExpressions: true,
}).program;
const programs = () => modules.map((file) => {
  const text = readFileSync(new URL(file, dir), 'utf8');
  return { file, program: programOf(text) };
});

type Syntax = {
  type?: string;
  name?: string;
  value?: string;
  importKind?: string;
  callee?: Syntax;
  object?: Syntax;
  property?: Syntax;
  source?: Syntax;
};

const syntaxNodes = function* (node: unknown): Generator<Syntax> {
  if (!node || typeof node !== 'object') return;
  if ('type' in node) yield node as Syntax;
  for (const child of Object.values(node)) yield* syntaxNodes(child);
};

const callees = (program: ReturnType<typeof programOf>) => [...syntaxNodes(program)].flatMap(({ type, callee }) =>
  callee && (type === 'CallExpression' || type === 'OptionalCallExpression') ? [callee] : []);
const callsFetch = (program: ReturnType<typeof programOf>) => callees(program).some((callee) => callee.name === 'fetch');
const callsGlobalFetch = (program: ReturnType<typeof programOf>) => callees(program).some(({ object, property }) =>
  object?.name === 'globalThis' && (property?.name ?? property?.value) === 'fetch');

it('FAULT: rubric modules have no direct fetch calls', { meta: { guards: ['R366.6'] } }, () => {
  expect(programs().filter(({ program }) => callsFetch(program)).map(({ file }) => file)).toEqual([]);
});

const offline = new Set([
  'node:crypto', 'node:fs', 'node:path', 'node:url', 'node:util', 'yaml', 'zod', '@tutor/shared',
  '../explain', '../labels', '../make-ten', '../paths', '../practice',
  './agree', './batch', './cards', './examples', './sheet', './status',
]);
const unexpectedImports = (program: ReturnType<typeof programOf>, kind: 'ImportDeclaration' | 'ImportExpression') =>
  [...syntaxNodes(program)].flatMap((node) => {
    if (node.type !== kind || node.importKind === 'type') return [];
    const source = node.source?.type === 'StringLiteral' ? node.source.value : undefined;
    return source && offline.has(source) ? [] : [source ?? '(computed import)'];
  });

it('FAULT: rubric runtime imports stay offline even over several lines', { meta: { guards: ['R366.7'] } }, () => {
  const unexpected = programs().flatMap(({ file, program }) =>
    unexpectedImports(program, 'ImportDeclaration').map((source) => `${file}: ${source}`));
  expect(unexpected).toEqual([]);
});

it('FAULT: rubric modules cannot call globalThis.fetch', { meta: { guards: ['R366.40'] } }, () => {
  expect(callsGlobalFetch(programOf("function probe() { return globalThis.fetch('https://example.com'); }"))).toBe(true);
  expect(programs().filter(({ program }) => callsGlobalFetch(program)).map(({ file }) => file)).toEqual([]);
});

it('FAULT: dynamic rubric imports stay offline', { meta: { guards: ['R366.41'] } }, () => {
  expect(unexpectedImports(programOf("function probe() { return import('node:http'); }"), 'ImportExpression')).toEqual(['node:http']);
  expect(unexpectedImports(programOf("import('node:fs');"), 'ImportExpression')).toEqual([]);
  const unexpected = programs().flatMap(({ file, program }) =>
    unexpectedImports(program, 'ImportExpression').map((source) => `${file}: ${source}`));
  expect(unexpected).toEqual([]);
});
