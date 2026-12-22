import { expect, it } from 'vitest';
import { architecture } from './architecture';

const file = (path: string, text: string) => ({ path, text });
const web = (text: string) => file('web/src/view.tsx', text);
const shared = (text: string) => file('shared/src/core.ts', text);

it('rejects server and provider leaks even through aliases, re-exports and dynamic imports', () => {
  const bad = [
    web("import { x as safe } from '../../backend/src/config'"),
    web("void import('openai')"),
    shared("export * from '../../web/src/api'"),
    shared("import { api } from '@tutor/backend'"),
    file('backend/src/routes/test.ts', "const db = require('node:sqlite')"),
  ];
  expect(architecture(bad)).toHaveLength(5);
  expect(architecture([web("const doc = \"void import('openai')\"")])).toEqual([]);
});
it('detects unused exports, preserves dynamic consumers and follows a shared barrel', () => {
  const unused = shared('export const live = 1, dead = 2');
  const barrel = file('shared/src/index.ts', "export * from './core'");
  const user = web("import { live as x } from '@tutor/shared'");
  expect(architecture([unused, barrel, user]).map(i => i.message)).toEqual(['unused export dead']);
  expect(architecture([unused, barrel, web("const { live } = await import('@tutor/shared')")]))
    .toEqual([expect.objectContaining({ message: 'unused export dead' })]);
  expect(architecture([unused, web("void import('../../shared/src/core')")])).toEqual([]);
});
it('rejects bare Node builtins in shared/web code and catches unused local export lists', { meta: { guards: ['R122.1'] } }, () => {
  expect(architecture([shared("import { readFile } from 'fs/promises'; void readFile;")]).map(i => i.message))
    .toEqual(['forbidden import fs/promises']);
  expect(architecture([web("import { readFileSync } from 'fs'; void readFileSync;")]).map(i => i.message))
    .toEqual(['forbidden import fs']);
  expect(architecture([shared('const x = 1, y = 2; export { x, y as dead };')]).map(i => i.message))
    .toEqual(['unused export x', 'unused export dead']);
  expect(architecture([shared('const x = 1; export { x as live };'), web("import { live } from '../../shared/src/core'")]))
    .toEqual([]);
  expect(architecture([shared('import fs = require("fs"); void fs;')]).map(i => i.message))
    .toEqual(['forbidden import fs']);
  expect(architecture([shared('export const { x, nested: [y] } = { x: 1, nested: [2] };')]).map(i => i.message))
    .toEqual(['unused export x', 'unused export y']);
  expect(architecture([
    file('shared/src/a.ts', 'export const x = 1;'),
    file('shared/src/b.ts', "export { x as dead } from './a'; export * as ns from './a';"),
  ]).map(i => i.message)).toEqual(['unused export dead', 'unused export ns']);
  expect(architecture([
    file('web/src/view.ts', "import './view.test.helper';"),
    file('web/src/view.test.helper.ts', "import 'fs';"),
  ]).map(i => i.message)).toEqual(['forbidden import fs']);
  expect(architecture([
    file('web/src/view.ts', "import './view.test';"),
    file('web/src/view.test.ts', "import 'fs';"),
  ]).map(i => i.message)).toEqual(['forbidden import ./view.test']);
});
