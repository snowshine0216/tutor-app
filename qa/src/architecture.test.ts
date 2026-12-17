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
