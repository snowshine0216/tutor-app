// After the journeys, compares the pages each one really opened with its routes in the feature map (T153, REACH).
// The trace of a journey holds the address of every page it touched, also after a tab click or inside a helper.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { FEATURE_MAP, readRecipes, type Recipe } from '../src/blast/recipes';

type Visit = { file: string; pages: readonly string[] };
type JourneyVisit = Visit & { title: string };

const snapshotUrl = (line: string): string | undefined => {
  try {
    const event = JSON.parse(line);
    return event?.type === 'frame-snapshot' ? event.snapshot?.frameUrl : undefined;
  } catch { return undefined; }
};

const appPath = (url: string): string | undefined => {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:') return undefined;
    if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') return undefined;
    return parsed.pathname;
  } catch { return undefined; }
};

export const pagesInTrace = (trace: string): string[] => {
  const paths = trace.split('\n').map(snapshotUrl).map(url => url ? appPath(url) : undefined);
  return [...new Set(paths.filter((path): path is string => path !== undefined))];
};

export const unlistedPages = (visits: readonly Visit[], recipes: readonly Pick<Recipe, 'id' | 'spec' | 'routes'>[]): string[] =>
  [...new Set(visits.flatMap(({ file, pages }) => {
    const recipe = recipes.find(({ spec }) => basename(spec) === basename(file));
    if (!recipe) return [`${basename(file)} is not in the feature map`];
    return pages.filter(page => page !== '/' && !recipe.routes.includes(page)).map(page => `${recipe.id} opens ${page}`);
  }))];

const unzipText = (zip: string, name: string): string =>
  execFileSync('unzip', ['-p', zip, name], { encoding: 'utf8', maxBuffer: 1024 ** 3, stdio: ['ignore', 'pipe', 'ignore'] });

const readTrace = (zip: string): string => {
  const names = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    .split('\n').filter(name => name.endsWith('.trace'));
  return names.map(name => unzipText(zip, name)).join('\n');
};

const tracePages = (zip: string): string[] => {
  try { return pagesInTrace(readTrace(zip)); } catch { return []; }
};

export default class VisitedPages implements Reporter {
  private readonly visits = new Map<TestResult, JourneyVisit>();

  onTestEnd(test: TestCase, result: TestResult) {
    if (result.status === 'skipped') return;
    const pages = result.attachments.flatMap(a => a.name === 'trace' && a.path ? tracePages(a.path) : []);
    this.visits.set(result, { file: test.location.file, title: test.title, pages });
  }

  async onEnd(): Promise<Pick<FullResult, 'status'> | undefined> {
    const visits = [...this.visits.values()];
    const map = new URL(`../../${FEATURE_MAP}`, import.meta.url);
    const missing = [
      ...visits.filter(v => !v.pages.length).map(v => `${v.title}: no readable trace with an app page address`),
      ...unlistedPages(visits.filter(v => v.pages.length), readRecipes(readFileSync(map, 'utf8'))),
    ];
    if (!missing.length) return undefined;
    process.stderr.write(`Pages missing from the routes in the verification feature README:\n${missing.join('\n')}\n`);
    return { status: 'failed' };
  }
}
