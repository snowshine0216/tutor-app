import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parse } from 'yaml';
import { expect, it } from 'vitest';
import { journeysFrom } from './journeys';
import { pngFixture } from './grade-fixture';
import { caseGaps } from './proof-coverage';
import { stepGaps } from './reconcile';

const read = (path: string) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const recipes = parse(read('qa/feature-map.yaml')).journeys;
const label = '1 diagram-sheet-readings';
const file = process.env.T107_REPORT;
const dir = file ? dirname(dirname(file)) : '.';
const fixture = () => ({ suites: [{ specs: recipes[0].cases.map((title: string, i: number) => {
  const names = recipes[0].caseSteps[title];
  const attachments = names.map((name: string) => ({ name, contentType: 'image/png', path: i + '-' + name + '.png' }));
  return { title, file: 'j1-check.spec.ts', tests: [{ results: [{ attachments }] }] };
}) }] });

it('rejects a moved J1 screenshot', { meta: { guards: ['R227.1'] } }, () => {
  const json = file ? JSON.parse(readFileSync(file, 'utf8')) : fixture();
  const map = file ? recipes : recipes.slice(0, 1);
  const check = () => [
    stepGaps(map.map((r: { spec: string }) => r.spec), json, read),
    caseGaps(map, journeysFrom(json, dir), p => file ? readFileSync(join(dir, p)) : pngFixture),
  ];
  expect(check()).toEqual([[], []]);
  const [first, , off] = json.suites[0].specs.map((s: any) => s.tests[0].results.at(-1).attachments);
  const index = off.findIndex((a: { name: string }) => a.name === label);
  expect(index).toBeGreaterThanOrEqual(0);
  first.push(...off.splice(index, 1));
  const [runtime, screenshots] = check();
  expect(runtime).toEqual([map[0].spec + ' declared but not attached ' + label, map[0].spec + ' attached but not declared ' + label]);
  expect(screenshots).toEqual([map[0].cases[0] + ' step mismatch', map[0].cases[2] + ' step mismatch']);
});
