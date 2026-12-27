import { expect, it } from 'vitest';
import { reach } from './reach';

const files = {
  'web/src/App.tsx': "import { Read } from './pages/Read'; import { Talk } from './pages/Talk'; const PAGES = { '/read': Read, '/talk': Talk };",
  'web/src/pages/Read.tsx': "export { View as Read } from '../reading/view';",
  'web/src/pages/Talk.tsx': "import('../common'); export const Talk = () => null;",
  'web/src/reading/view.ts': "import { common } from '../common'; export const View = common;",
  'web/src/common.ts': 'export const common = () => null;',
};
const recipes = [
  { routes: ['/read'], id: 'J1' }, { routes: ['/read', '/talk'], id: 'J2' }, { routes: ['/talk', '/api/talk'], id: 'J3' },
];

it('selects journeys of pages that import the change directly or through a re-export', { meta: { guards: ['R362.5'] } }, () => {
  expect(reach(files, ['web/src/reading/view.ts'], recipes)).toEqual({ pages: ['/read'], journeys: ['J1', 'J2'] });
  expect(reach(files, ['web/src/common.ts'], recipes)).toEqual({ pages: ['/read', '/talk'], journeys: ['J1', 'J2', 'J3'] });
});

it('rejects unreadable imports, unmounted modules and routes without a recipe', { meta: { guards: ['R362.6'] } }, () => {
  const view = 'web/src/reading/view.ts';
  for (const text of ["import('../missing')", 'import(unknown)', 'import.meta.glob("./*.ts")', 'import(']) {
    expect(reach({ ...files, [view]: text }, [view], recipes)).toHaveProperty('error');
  }
  expect(reach({ ...files, 'web/src/lost.ts': '' }, ['web/src/lost.ts'], recipes)).toHaveProperty('error');
  expect(reach(files, [view], [])).toHaveProperty('error');
});

it('counts a page component also rendered by the app shell as reaching every page', { meta: { guards: ['R362.24'] } }, () => {
  const shared = { ...files, 'web/src/main.tsx': "import './App';",
    'web/src/App.tsx': files['web/src/App.tsx'] + ' export const Header = () => <Read />;' };
  expect(reach(shared, ['web/src/reading/view.ts'], recipes)).toEqual({ pages: ['/read', '/talk'], journeys: ['J1', 'J2', 'J3'] });
});

it('unions the page reach of distinct changed files and fails when only one is unreadable', { meta: { guards: ['R362.25'] } }, () => {
  const paths = ['web/src/reading/view.ts', 'web/src/pages/Talk.tsx'];
  expect(reach(files, paths, recipes)).toEqual({ pages: ['/read', '/talk'], journeys: ['J1', 'J2', 'J3'] });
  expect(reach({ ...files, 'web/src/orphan.ts': '' }, [...paths, 'web/src/orphan.ts'], recipes)).toHaveProperty('error');
  expect(reach(files, paths, [recipes[0]])).toHaveProperty('error');
});

it('follows CSS module composes-from edges in the reach graph and rejects unresolvable ones', { meta: { guards: ['R362.39'] } }, () => {
  const cssFiles = {
    ...files,
    'web/src/pages/Read.tsx': "import './Read.module.css'; export const Read = () => null;",
    'web/src/pages/Read.module.css': '.a { color: red; }\n',
    'web/src/pages/Talk.tsx': "import '../fx.module.css'; export const Talk = () => null;",
    'web/src/fx.module.css': '.b { composes: a from "./pages/Read.module.css"; }\n',
  };
  expect(reach(cssFiles, ['web/src/pages/Read.module.css'], recipes)).toEqual({ pages: ['/read', '/talk'], journeys: ['J1', 'J2', 'J3'] });
  const broken = { ...cssFiles, 'web/src/fx.module.css': '.b { composes: a from "./missing.module.css"; }\n' };
  expect(reach(broken, ['web/src/pages/Read.module.css'], recipes)).toHaveProperty('error');
  const bare = { ...cssFiles, 'web/src/fx.module.css': '.b { composes: a from local; }\n' };
  expect(reach(bare, ['web/src/pages/Read.module.css'], recipes)).toHaveProperty('error');
});

it('fails closed on ambiguous module candidates while accepting exact imports', { meta: { guards: ['R362.58'] } }, () => {
  const js = 'web/src/common.js';
  const talk = 'web/src/pages/Talk.tsx';
  const view = 'web/src/reading/view.ts';
  const both = { ...files, [js]: files['web/src/common.ts'], [view]: files[view].replace('../common', '../common.js') };
  expect.soft(reach(both, [js], recipes)).toHaveProperty('error', expect.stringContaining('../common'));
  expect.soft(reach({ ...files, 'web/src/common/index.ts': '' }, [talk], recipes)).toHaveProperty('error');
  const exact = { ...both, [talk]: both[talk].replace('../common', '../common.js'),
    [view]: files[view].replace('../common', '../common.ts') };
  expect(reach(exact, [js], recipes)).toEqual({ pages: ['/talk'], journeys: ['J2', 'J3'] });
});
