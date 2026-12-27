// After the journeys, compares the pages each one really opened with its routes in the feature map (T153, REACH).
// The trace of a journey holds the address of every page it touched, also after a tab click or inside a helper.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { FEATURE_MAP, readRecipes, type Recipe } from '../src/blast/recipes';

type Visit = { file: string; pages: readonly string[] };

export const pagesInTrace = (trace: string, origin: string): string[] => {
  const urls = [...trace.matchAll(/"frameUrl":"([^"]+)"/g)].map(m => m[1]!).filter(url => url.startsWith(origin + '/'));
  return [...new Set(urls.map(url => new URL(url).pathname))];
};

export const unlistedPages = (visits: readonly Visit[], recipes: readonly Pick<Recipe, 'id' | 'spec' | 'routes'>[]): string[] =>
  [...new Set(visits.flatMap(({ file, pages }) => {
    const recipe = recipes.find(({ spec }) => basename(spec) === basename(file));
    if (!recipe) return [`${basename(file)} is not in the feature map`];
    return pages.filter(page => page !== '/' && !recipe.routes.includes(page)).map(page => `${recipe.id} opens ${page}`);
  }))];

const readTrace = (zip: string): string =>
  execFileSync('unzip', ['-p', zip, '*.trace'], { encoding: 'utf8', maxBuffer: 1024 ** 3, stdio: ['ignore', 'pipe', 'ignore'] });

export default class VisitedPages implements Reporter {
  private readonly traces = new Map<string, string[]>();

  onTestEnd(test: TestCase, result: TestResult) {
    const zips = result.attachments.filter(a => a.name === 'trace' && a.path && existsSync(a.path)).map(a => a.path!);
    this.traces.set(test.location.file, [...this.traces.get(test.location.file) ?? [], ...zips]);
  }

  async onEnd(): Promise<Pick<FullResult, 'status'> | undefined> {
    const origin = `http://127.0.0.1:${process.env.QA_PORT ?? 8788}`;
    const visits = [...this.traces].flatMap(([file, zips]) => zips.map(zip => ({ file, pages: pagesInTrace(readTrace(zip), origin) })));
    const map = new URL(`../../${FEATURE_MAP}`, import.meta.url);
    const missing = unlistedPages(visits, readRecipes(readFileSync(map, 'utf8')));
    if (visits.length && !visits.some(({ pages }) => pages.length)) missing.push('no page address was found in any trace');
    if (!missing.length) return undefined;
    process.stderr.write(`Pages missing from the routes in the verification feature README:\n${missing.join('\n')}\n`);
    return { status: 'failed' };
  }
}
