import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { FEATURE_MAP, readRecipes } from './recipes';

const read = (path: string) => readFileSync(new URL('../../../' + path, import.meta.url), 'utf8');
const openedPages = (spec: string) => [...new Set([...read(spec).matchAll(/\.goto\(\s*['"`](\/[^'"`?#$]*)/g)].map(m => m[1]))];

// The reach of a small change picks journeys by these pages: a page that is opened but not declared would be left out.
it('every page a journey opens stands among its routes in the feature map', { meta: { guards: ['R362.47'] } }, () => {
  const missing = readRecipes(read(FEATURE_MAP)).flatMap(({ id, spec, routes }) =>
    openedPages(spec).filter(page => page !== '/' && !routes.includes(page)).map(page => `${id} ${page}`));
  expect(missing).toEqual([]);
});
