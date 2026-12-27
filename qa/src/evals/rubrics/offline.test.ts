import { parse } from '@babel/parser';
import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

const dir = new URL('./', import.meta.url);
const modules = readdirSync(dir).filter((f) => /\.[cm]?ts$/.test(f) && !f.endsWith('.test.ts'));
const programs = () => modules.map((file) => {
  const text = readFileSync(new URL(file, dir), 'utf8');
  return { file, program: parse(text, { sourceType: 'module', plugins: ['typescript'] }).program };
});

type Syntax = { type?: string; callee?: { type: string; name?: string } };

const callsFetch: (node: unknown) => boolean = (node) => {
  if (!node || typeof node !== 'object') return false;
  const { type, callee } = node as Syntax;
  if ((type === 'CallExpression' || type === 'OptionalCallExpression') && callee?.name === 'fetch') return true;
  return Object.values(node).some(callsFetch);
};

it('FAULT: rubric modules have no direct fetch calls', { meta: { guards: ['R366.6'] } }, () => {
  expect(programs().filter(({ program }) => callsFetch(program)).map(({ file }) => file)).toEqual([]);
});

it('FAULT: rubric runtime imports stay offline even over several lines', { meta: { guards: ['R366.7'] } }, () => {
  const offline = new Set([
    'node:crypto', 'node:fs', 'node:path', 'node:url', 'node:util', 'yaml', 'zod', '@tutor/shared',
    '../explain', '../labels', '../make-ten', '../paths', '../practice',
    './agree', './batch', './cards', './examples', './sheet', './status',
  ]);
  const unexpected = programs().flatMap(({ file, program }) => program.body.flatMap((node) => {
    if (node.type !== 'ImportDeclaration' || node.importKind === 'type' || offline.has(node.source.value)) return [];
    return [`${file}: ${node.source.value}`];
  }));
  expect(unexpected).toEqual([]);
});
