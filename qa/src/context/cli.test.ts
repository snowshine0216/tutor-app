import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { parseArgs } from './cli';

const ROOT = resolve(import.meta.dirname, '../../..');

describe('context CLI arguments', () => {
  it('separates target paths, hints and the json flag', () => {
    const a = parseArgs([resolve(ROOT, 'web/src/a.ts'), '--hint', '下一题', '--json']);
    expect(a).toMatchObject({ targets: ['web/src/a.ts'], hints: ['下一题'], json: true });
  });
});
