import { parse } from '@babel/parser';
import { isBuiltin } from 'node:module';
import { posix } from 'node:path';
import type { SourceFile, Finding } from './checks/types';

type Edge = { source: string; names: string[]; line: number; star?: boolean };
type Symbol = { name: string; line: number };
const moduleKey = (path: string) => path.replace(/\.[cm]?[jt]sx?$/, '');
const application = /^(shared|web|backend)\/src\//;
const isTestFile = (path: string) => /\.test\.[cm]?[jt]sx?$/.test(path);
const provider = /^(openai|@anthropic-ai|@google\/genai|@volcengine|@ai-sdk|@tutor\/backend)(\/|$)/;
const finding = (path: string, line: number, message: string): Finding => ({ check: 'C9', path, line, message });

const forbidden = (from: string, to: string) => {
  if (/\.test$/.test(to)) return true;
  if (from.startsWith('shared/')) return /^(backend|web|qa|@tutor\/web|@tutor\/qa)(\/|$)|^node:/.test(to) || isBuiltin(to) || provider.test(to);
  if (from.startsWith('web/')) return /^(backend|qa|@tutor\/qa)(\/|$)|^node:/.test(to) || isBuiltin(to) || provider.test(to);
  return from.startsWith('backend/src/routes/') && ['node:sqlite', 'sqlite', 'better-sqlite3', 'sqlite3'].includes(to);
};

const stringValue = (node: unknown): string | undefined => {
  const n = node as { type?: string; value?: string; expressions?: unknown[]; quasis?: { value?: { cooked?: string } }[] } | undefined;
  if (n?.type === 'StringLiteral' && n.value) return n.value;
  if (n?.type === 'TemplateLiteral' && n.expressions?.length === 0) return n.quasis?.[0]?.value?.cooked;
  return undefined;
};

const bindingNames = (node: unknown): string[] => {
  const n = node as { type?: string; name?: string; left?: unknown; argument?: unknown; elements?: unknown[]; properties?: { type?: string; value?: unknown; argument?: unknown }[] } | null | undefined;
  if (!n || typeof n !== 'object') return [];
  if (n.type === 'Identifier' && n.name) return [n.name];
  if (n.type === 'AssignmentPattern') return bindingNames(n.left);
  if (n.type === 'RestElement') return bindingNames(n.argument);
  if (n.type === 'ArrayPattern') return (n.elements ?? []).flatMap(bindingNames);
  if (n.type === 'ObjectPattern') return (n.properties ?? []).flatMap(p => bindingNames(p.type === 'RestElement' ? p.argument : p.value));
  return [];
};

// Static string imports only. A namespace or dynamic consumer may access any member.
const expressions = (node: unknown, edges: Edge[], selection?: string[]): void => {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) return node.forEach(child => expressions(child, edges));
  const n = node as { type?: string; callee?: { name?: string }; arguments?: unknown[]; source?: unknown; expression?: unknown;
    qualifier?: { name?: string }; id?: { type: string; properties: {key?: {name?: string}}[] }; loc?: { start: { line: number } } };
  if (!n.type) return;
  const source = n.type === 'ImportExpression' ? n.source : n.type === 'TSImportType' ? n.source
    : n.type === 'TSExternalModuleReference' ? n.expression
      : n.type === 'CallExpression' && n.callee?.name === 'require' ? n.arguments?.[0] : undefined;
  const spec = stringValue(source);
  if (spec) {
    const names = n.qualifier?.name ? [n.qualifier.name] : selection ?? ['*'];
    edges.push({ source: spec, names, line: n.loc?.start.line ?? 1 });
  }
  const picked = n.type === 'VariableDeclarator' && n.id?.type === 'ObjectPattern'
    ? n.id.properties.map(p => p.key?.name ?? '*') : undefined;
  for (const [key, child] of Object.entries(n)) {
    expressions(child, edges, key === 'init' ? picked : n.type === 'AwaitExpression' ? selection : undefined);
  }
};

const analyze = ({ path, text }: SourceFile) => {
  const program = parse(text, { sourceType: 'unambiguous', plugins: path.endsWith('x') ? ['typescript', 'jsx'] : ['typescript'] }).program;
  const edges: Edge[] = [];
  const exports: Symbol[] = [];
  for (const node of program.body) {
    const line = node.loc?.start.line ?? 1;
    if (node.type === 'ImportDeclaration') {
      edges.push({ source: node.source.value, line, names: node.specifiers.map(s =>
        s.type === 'ImportSpecifier' ? ('name' in s.imported ? s.imported.name : s.imported.value)
          : s.type === 'ImportDefaultSpecifier' ? 'default' : '*') });
    }
    if (node.type === 'ExportAllDeclaration') edges.push({ source: node.source.value, line, names: [], star: true });
    if (node.type === 'ExportDefaultDeclaration') exports.push({ name: 'default', line });
    if (node.type !== 'ExportNamedDeclaration') continue;
    if (node.source) edges.push({ source: node.source.value, line, names: node.specifiers.map(s =>
      s.type === 'ExportSpecifier' ? ('name' in s.local ? s.local.name : s.local.value) : '*') });
    for (const s of node.specifiers) {
      if (s.type === 'ExportSpecifier' || s.type === 'ExportNamespaceSpecifier') {
        exports.push({ name: s.exported.type === 'Identifier' ? s.exported.name : s.exported.value, line });
      }
    }
    const d = node.declaration;
    if (d?.type === 'VariableDeclaration') {
      for (const value of d.declarations) for (const name of bindingNames(value.id)) exports.push({ name, line });
    } else if (d && 'id' in d && d.id?.type === 'Identifier') exports.push({ name: d.id.name, line });
  }
  expressions(program, edges);
  return { path, key: moduleKey(path), edges, exports };
};

export const architecture = (files: readonly SourceFile[], retained: readonly string[] = []): Finding[] => {
  const modules = files.filter(f => /\.[cm]?[jt]sx?$/.test(f.path)).map(analyze);
  const keys = new Set(modules.map(m => m.key));
  const uses = new Set<string>();
  const issues: Finding[] = [];
  const stars = new Map<string, string[]>();
  for (const m of modules) {
    for (const e of m.edges) {
      const raw = e.source === '@tutor/shared' ? 'shared/src/index' : e.source.startsWith('.')
        ? moduleKey(posix.join(posix.dirname(m.path), e.source)) : e.source;
      const to = keys.has(raw + '/index') && !keys.has(raw) ? raw + '/index' : raw;
      if (application.test(m.path) && !isTestFile(m.path) && forbidden(m.path, to)) {
        issues.push(finding(m.path, e.line, 'forbidden import ' + e.source));
      }
      if (e.star) stars.set(m.key, [...stars.get(m.key) ?? [], to]);
      for (const name of e.names) uses.add(to + '#' + name);
    }
  }
  for (const entry of uses) {
    const [key, name] = entry.split('#');
    for (const to of stars.get(key) ?? []) uses.add(to + '#' + name);
  }
  for (const m of modules.filter(m => application.test(m.path) && !isTestFile(m.path))) {
    for (const s of m.exports) {
      const id = m.key + '#' + s.name;
      if (!uses.has(id) && !uses.has(m.key + '#*') && !retained.includes(id)) {
        issues.push(finding(m.path, s.line, 'unused export ' + s.name));
      }
    }
  }
  return issues;
};
