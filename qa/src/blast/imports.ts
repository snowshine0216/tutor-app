import { posix } from 'node:path';
import { descend, literal, parseSource, type N } from '../guards/ast';

const EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mts', '.mjs', '.json'];
const tsFallback = (path: string): string[] => {
  const ext = posix.extname(path);
  if (ext === '.js') return [path.slice(0, -3) + '.ts', path.slice(0, -3) + '.tsx'];
  return /^\.(?:mjs|cjs|jsx)$/.test(ext) ? [path.slice(0, -ext.length) + ext.replace('js', 'ts')] : [];
};

export const relativeModule = (from: string, spec: string, exists: (path: string) => boolean) => {
  const exact = posix.join(posix.dirname(from), spec);
  if (exists(exact)) return exact;
  if (exists(exact + '/package.json')) return undefined;
  const candidates = [...tsFallback(exact), ...EXTENSIONS.map(ext => exact + ext),
    ...EXTENSIONS.map(ext => exact + '/index' + ext)].filter(exists);
  return candidates.length === 1 ? candidates[0] : undefined;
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
