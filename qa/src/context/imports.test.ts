import { describe, expect, it } from 'vitest';
import { buildGraph, importsOf } from './imports';

describe('static import graph', () => {
  it('reads static, re-export, dynamic and side-effect specifiers without executing code', () => {
    const text = `import a from './a';\nexport * from "./b";\nconst c = import('./c');\nimport './d.css';\nconst s = "from './no'";`;
    expect(importsOf(text)).toEqual(['./a', './b', './c', './d.css']);
  });

  it('resolves relative specifiers to tracked files and reports direct callers', () => {
    const files = { 'x/a.ts': `import { b } from './b';`, 'x/b.tsx': '', 'x/b.test.ts': `import './b';`, 'y/c.ts': `import '../x/b';` };
    const g = buildGraph(files);
    expect(g.callers('x/b.tsx')).toEqual(['x/a.ts', 'x/b.test.ts', 'y/c.ts']);
    expect(g.callers('x/a.ts')).toEqual([]);
  });

  it('maps the shared package specifier to its entry file and ignores unresolved packages', () => {
    const g = buildGraph({ 'shared/src/index.ts': '', 'web/a.ts': `import '@tutor/shared'; import 'react';` });
    expect(g.callers('shared/src/index.ts')).toEqual(['web/a.ts']);
  });
});
