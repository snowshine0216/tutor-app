import { expect, it } from 'vitest';
import { declaredSteps } from './journey-steps';
import { stepGaps } from './reconcile';

const spec = 'qa/e2e/journeys/x.spec.ts';
const body = (code: string) => `test('J1', () => { ${code} })`;
const call = "step(p,i,1,'one',fn)";

it('declares steps through const aliases', { meta: { guards: ['R224.1'] } }, () => {
  const read = () => `const f = () => ${call}; ${body('const run = f; run()')}`;
  expect(declaredSteps(spec, read)).toEqual(['1 one']);
});

const report = (name: string) => {
  const attachments = [{ name, path: 'x.png', contentType: 'image/png' }];
  const tests = [{ results: [{ attachments }] }];
  return { suites: [{ specs: [{ title: 'J1', file: 'x.spec.ts', tests }] }] };
};

it('rejects dead declarations and unexpected attachments', { meta: { guards: ['R224.2'] } }, () => {
  const read = () => body(`const dead = () => ${call}; if(false) step(p,i,2,'two',fn)`);
  const gaps = stepGaps([spec], report('3 extra'), read);
  expect(gaps).toEqual([`${spec} declared but not attached 1 one`, `${spec} declared but not attached 2 two`, `${spec} attached but not declared 3 extra`]);
});

it('matches labels within the reporting spec only', () => {
  const read = () => body(call);
  expect(stepGaps([spec], report('1 one'), read)).toEqual([]);
  expect(stepGaps([spec], report('video'), read)).toEqual([`${spec} declared but not attached 1 one`]);
  const other = spec.replace('x.', 'y.');
  expect(stepGaps([other], report('1 one'), read)).toEqual([
    `${other} declared but not attached 1 one`, `${spec} attached but not declared 1 one`,
  ]);
});

it('resolves imported aliases and primitive aliases without following cycles', () => {
  const code = "import * as ns from './mod'; const f = ns.helper;";
  const run = 'const a = b; const b = a; a(); const run = f; wrap(run);';
  const read = (path: string) => path === spec ? code + body(run) : "export function helper(){const snap = step; snap(p,i,2,'two',fn)}";
  expect(declaredSteps(spec, read)).toEqual(['2 two']);
});

it('uses final attempts across nested cases in a spec', () => {
  const attempt = (name: string) => ({ attachments: [{ name }] });
  const row = (name: string) => ({ title: 'J1', file: 'x.spec.ts', tests: [{ results: [attempt('9 stale'), attempt(name)] }] });
  const json = { suites: [{ suites: [{ specs: [row('1 one'), row('2 two')] }] }] };
  expect(stepGaps([spec], json, () => body(call + "; step(p,i,2,'two',fn)"))).toEqual([]);
  expect(stepGaps([spec], undefined, () => body(call))).toEqual([`${spec} declared but not attached 1 one`]);
});

it('limits aliases to const declarations in their block', () => {
  const read = () => `const f = () => ${call}; ${body('let run = f; run(); {const alias = f;} alias()')}`;
  expect(declaredSteps(spec, read)).toEqual([]);
});

it('ignores projects without attempts and rejects a missing label among several', () => {
  const empty = { file: 'x.spec.ts', tests: [{ results: [] }] };
  const json = { suites: [{ specs: [empty, ...report('1 one').suites[0].specs] }] };
  const read = () => body(call + "; step(p,i,2,'two',fn)");
  expect(stepGaps([spec], json, read)).toEqual([`${spec} declared but not attached 2 two`]);
});
