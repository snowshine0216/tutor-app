// Source text and guard shapes for the guard tests. Declarations live in strings, so this file declares none itself.
import { extract } from './extract';
import type { Guard } from './types';

export const FILE = 'qa/src/a.test.ts';
export const CHECK_FILE = 'qa/src/checks/a.ts';
export const JOURNEY = 'qa/e2e/journeys/a.spec.ts';

export const meta = (keys: string, rest = '') => `{ meta: { guards: [${keys}]${rest} } }`;
export const testSource = (title: string, keys: string, body = 'expect(f()).toBe(1);') =>
  `it('${title}', ${meta(keys)}, async () => { ${body} });`;

export const read = (text: string, path = FILE) => extract([{ path, text }]);
export const messages = (text: string, path = FILE) =>
  read(text, path).problems.map((p) => `${p.key ?? '-'} ${p.path}:${p.line} ${p.message}`);
export const guardsOf = (text: string, path = FILE): Guard[] => read(text, path).guards;
