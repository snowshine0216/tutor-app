import { relativeModule } from './imports';
import { descend, literal, parseSource, type N, type Source } from '../guards/ast';

export const ROUTER = 'web/src/App.tsx';
const pageObject = (source: Source): N => {
  const declarations = source.program.body.filter((n: N) => n.type === 'VariableDeclaration').flatMap((n: N) => n.declarations);
  const table = declarations.find((n: N) => n.id.name === 'PAGES')?.init;
  const object = table?.type === 'TSSatisfiesExpression' ? table.expression : table;
  if (object?.type !== 'ObjectExpression' || !object.properties.length) throw new Error('page routing table is unreadable');
  return object;
};

const page = (entry: N, imports: ReadonlyMap<string, string>, files: Readonly<Record<string, string>>) => {
  const route = literal(entry.key);
  const name = entry.value?.type === 'Identifier' ? entry.value.name : '';
  const spec = imports.get(name);
  const path = spec?.startsWith('./pages/') ? relativeModule(ROUTER, spec, target => Object.hasOwn(files, target)) : undefined;
  if (entry.type !== 'ObjectProperty' || entry.computed || !route?.startsWith('/') || !path) throw new Error('unreadable page route');
  return { route, path, name };
};

const outsideTable = (source: Source, table: N) => {
  const roots: N[] = source.program.body.filter((n: N) => n.type !== 'ImportDeclaration');
  return new Set(roots.flatMap(descend).filter(n => /^(?:JSX)?Identifier$/.test(n.type) && (n.start < table.start || n.end > table.end))
    .map(n => n.name));
};

export const pagesOf = (files: Readonly<Record<string, string>>) => {
  const source = parseSource({ path: ROUTER, text: files[ROUTER] });
  const imports = new Map<string, string>(source.program.body.filter((n: N) => n.type === 'ImportDeclaration')
    .flatMap((n: N) => n.specifiers.map((s: N) => [s.local.name, n.source.value])));
  const table = pageObject(source);
  const pages: ReturnType<typeof page>[] = table.properties.map((entry: N) => page(entry, imports, files));
  if (new Set(pages.map(p => p.route)).size !== pages.length) throw new Error('duplicate page route');
  const shell = outsideTable(source, table);
  return pages.map(({ name, ...entry }) => ({ ...entry, shared: shell.has(name) }));
};
