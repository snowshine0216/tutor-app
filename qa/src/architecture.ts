import { parse } from '@babel/parser';
import { posix } from 'node:path';
import type { SourceFile, Finding } from './checks/types';

type Edge = { source: string; names: string[]; line: number; star?: boolean };
type Symbol = { name: string; line: number };
const moduleKey = (path: string) => path.replace(/\.[cm]?[jt]sx?$/, '');
const application = /^(shared|web|backend)\/src\//;
const provider = /^(openai|@anthropic-ai|@google\/genai|@volcengine|@ai-sdk|@tutor\/backend)(\/|$)/;
const finding = (path: string, line: number, message: string): Finding => ({ check: 'C9', path, line, message });

const forbidden = (from: string, to: string) => {
  if (from.startsWith('shared/')) return /^(backend|web|qa|@tutor\/web)(\/|$)|^node:/.test(to) || provider.test(to);
  if (from.startsWith('web/')) return /^(backend|qa)(\/|$)|^node:/.test(to) || provider.test(to);
  return from.startsWith('backend/src/routes/') && ['node:sqlite', 'better-sqlite3', 'sqlite3'].includes(to);
};

// Static string imports only. A namespace or dynamic consumer may access any member.
const expressions = (node: unknown, edges: Edge[], selection?: string[]): void => {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) return node.forEach(child => expressions(child, edges));
  const n = node as { type?: string; callee?: { name?: string }; arguments?: unknown[]; source?: unknown;
    qualifier?: { name?: string }; id?: { type: string; properties: {key?: {name?: string}}[] }; loc?: { start: { line: number } } };
  if (!n.type) return;
  const source = n.type === 'ImportExpression' ? n.source : n.type === 'TSImportType' ? n.source
    : n.type === 'CallExpression' && n.callee?.name === 'require' ? n.arguments?.[0] : undefined;
  const ref = source as { type?: string; value?: string } | undefined;
  if (ref?.type === 'StringLiteral' && ref.value) {
    const names = n.qualifier?.name ? [n.qualifier.name] : selection ?? ['*'];
    edges.push({ source: ref.value, names, line: n.loc?.start.line ?? 1 });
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
    const d = node.declaration;
    if (d?.type === 'VariableDeclaration') {
      for (const value of d.declarations) if (value.id.type === 'Identifier') exports.push({ name: value.id.name, line });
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
      if (application.test(m.path) && !m.path.includes('.test.') && forbidden(m.path, to)) {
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
  for (const m of modules.filter(m => application.test(m.path) && !m.path.includes('.test.'))) {
    for (const s of m.exports) {
      const id = m.key + '#' + s.name;
      if (!uses.has(id) && !uses.has(m.key + '#*') && !retained.includes(id)) {
        issues.push(finding(m.path, s.line, 'unused export ' + s.name));
      }
    }
  }
  return issues;
};
