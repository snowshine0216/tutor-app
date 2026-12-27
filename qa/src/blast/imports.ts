import { posix } from 'node:path';
import { descend, literal, parseSource, type N } from '../guards/ast';

export const relativeModule = (from: string, spec: string, exists: (path: string) => boolean) => {
  const base = posix.join(posix.dirname(from), spec.replace(/\.[cm]?js$/, ''));
  return [posix.join(posix.dirname(from), spec), ...['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '/index.ts', '/index.tsx'].map(ext => base + ext)]
    .find(exists);
};

const importSource = (node: N): N[] => {
  if (/^(ImportDeclaration|ExportAllDeclaration|ExportNamedDeclaration|ImportExpression|TSImportType)$/.test(node.type)) {
    const source = node.source ?? node.argument;
    return source ? [source] : [];
  }
  if (node.type === 'TSExternalModuleReference') return [node.expression];
  if (node.type === 'CallExpression' && node.callee.name === 'require') return [node.arguments[0]];
  return [];
};

export const imports = (path: string, text: string, web = false): string[] => {
  const nodes = descend(parseSource({ path, text }).program);
  if (web && nodes.some(n => n.type === 'MetaProperty' && n.meta.name === 'import')) throw new Error(path + ': computed import.meta use');
  return nodes.flatMap(importSource).map(source => {
    const spec = literal(source);
    if (!spec) throw new Error(path + ': unresolved import (computed)');
    return spec;
  });
};
