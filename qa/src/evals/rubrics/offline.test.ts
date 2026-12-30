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
  exportKind?: string;
  callee?: Syntax;
  object?: Syntax;
  property?: Syntax;
  source?: Syntax | null;
};

const syntaxNodes = function* (node: unknown): Generator<Syntax> {
  if (!node || typeof node !== 'object') return;
  if ('type' in node) yield node as Syntax;
  for (const child of Object.values(node)) yield* syntaxNodes(child);
};

const callees = (program: ReturnType<typeof programOf>) => [...syntaxNodes(program)].flatMap(({ type, callee }) =>
  callee && (type === 'CallExpression' || type === 'OptionalCallExpression') ? [callee] : []);
const callsFetch = (program: ReturnType<typeof programOf>) => callees(program).some((callee) => callee.name === 'fetch');
const GLOBALS = ['globalThis', 'global', 'self', 'window'];
const callsGlobalFetch = (program: ReturnType<typeof programOf>) => callees(program).some(({ object, property }) =>
  GLOBALS.includes(object?.name ?? '') && (property?.name ?? property?.value) === 'fetch');

it('FAULT: rubric modules have no direct fetch calls', { meta: { guards: ['R366.6'] } }, () => {
  expect(programs().filter(({ program }) => callsFetch(program)).map(({ file }) => file)).toEqual([]);
});

const offline = new Set([
  'node:crypto', 'node:fs', 'node:path', 'node:url', 'node:util', 'yaml', 'zod', '@tutor/shared',
  '../explain', '../labels', '../make-ten', '../paths', '../practice',
  '../teach/cases', '../teach/runner', '../teach/types',
  '../understand/cases', '../understand/replay',
  './agree', './batch', './cards', './examples', './sheet', './status',
  './talk-examples', './talk-replay', './talk-sheets', './talk-sync', './talk-worker',
  './understand-examples', './understand-replay', './understand-sheets', './understand-sync', './understand-worker',
  'node:worker_threads', 'node:os',
]);
const unexpectedImports = (program: ReturnType<typeof programOf>, kind: string) =>
  [...syntaxNodes(program)].flatMap((node) => {
    if (node.type !== kind || node.importKind === 'type' || node.exportKind === 'type' || node.source === null) return [];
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

it('FAULT: rubric re-exports stay offline and fetch is caught on every global name', { meta: { guards: ['R366.48'] } }, () => {
  const reExports = (program: ReturnType<typeof programOf>) => ['ExportNamedDeclaration', 'ExportAllDeclaration'].flatMap((kind) => unexpectedImports(program, kind));
  expect(reExports(programOf("export { request } from 'node:http'; export * from 'node:https'; export const local = 1; export type { A } from './a';")))
    .toEqual(['node:http', 'node:https']);
  expect(programs().flatMap(({ file, program }) => reExports(program).map((source) => `${file}: ${source}`))).toEqual([]);
  expect(['global', 'self', 'window'].filter((name) => !callsGlobalFetch(programOf(`${name}.fetch('https://example.com');`)))).toEqual([]);
});
