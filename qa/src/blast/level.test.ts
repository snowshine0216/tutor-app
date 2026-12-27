import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { focusCheck } from '../checks/focus';
import { classify, type Change } from './level';
import { parsePolicy } from './policy';

const policy = parsePolicy(readFileSync(new URL('../../blast-policy.json', import.meta.url), 'utf8'));
const change = (path: string, lines = 1): Change => ({ path, lines, before: '', after: '' });
const web = (pages: string[] = ['/read']) => ({ pages, journeys: ['J11'] });
const level = (...paths: string[]) => classify(paths.map(p => change(p)), policy, web()).level;

it('classifies every path category and lets the highest risk win', { meta: { guards: ['R362.1'] } }, () => {
  const small = ['docs/guide.md', 'web/src/example.test.ts', 'web/src/read/Local.tsx', 'web/src/read/local.module.css'];
  const medium = ['backend/src/routes/new.ts', 'shared/src/new.ts', 'backend/src/brain/prompts.ts', 'qa/evals/cases.json',
    'web/src/pages/Settings.tsx', 'web/src/styles.css', 'CLAUDE.md', 'AGENTS.md', '.claude/skills/verify-tutor/SKILL.md'];
  const large = ['shared/src/verify.ts', 'backend/src/brain/parse.ts', 'backend/src/store/migrations.ts',
    'backend/src/voice/relay.ts', 'backend/src/brain/providers/qwen.ts', 'backend/.env.example', 'backend/src/safety.ts',
    'deploy/start.sh', 'package-lock.json', 'qa/src/verify.ts', '.github/workflows/verify.yml', '.githooks/pre-push',
    'qa/src/guards/changes.ts', 'web/vitest.config.ts', 'new-folder/readme.md'];
  expect(small.map(p => level(p))).toEqual(small.map(() => 'Small'));
  expect(medium.map(p => level(p))).toEqual(medium.map(() => 'Medium'));
  expect(large.map(p => level(p))).toEqual(large.map(() => 'Large'));
  expect(level(...small, ...medium, ...large)).toBe('Large');
});

it('counts product lines and makes unproved or shared reach conservative', { meta: { guards: ['R362.2'] } }, () => {
  const file = change('web/src/reading/view.ts', 150);
  expect(classify([file], policy, web()).level).toBe('Small');
  expect(classify([{ ...file, lines: 151 }], policy, web()).level).toBe('Medium');
  expect(classify([file], policy, web(['/read', '/talk'])).level).toBe('Medium');
  expect(classify([file], policy, { error: 'unresolved import' }).level).toBe('Large');
  expect(classify([file], undefined, web()).level).toBe('Large');
});

const test = (title: string, value = 1) => `it('${title}', { meta: { guards: ['R1.1'] } }, () => expect(1).toBe(${value}));`;

it('escalates deleted tests, renamed tests, removed guards and edited expectations', { meta: { guards: ['R362.3'] } }, () => {
  const path = 'shared/src/view.test.ts';
  const before = test('stays');
  const check = (after?: string) => classify([{ path, lines: 3, before, after }], policy, web()).level;
  expect(check()).toBe('Large');
  expect(check(test('renamed'))).toBe('Large');
  expect(check(before.replace("R1.1", "R1.2"))).toBe('Large');
  expect(check(test('stays', 2))).toBe('Medium');
  expect(check(before + "\nit('added', () => expect(2).toBe(2));")).toBe('Small');
  expect(check('it(')).toBe('Large');
});

it('escalates indirect edits to test expectations in existing files', { meta: { guards: ['R362.4'] } }, () => {
  const path = 'web/src/view.test.ts';
  const before = "const answer = 2; it('checks', () => expect(read()).toBe(answer));";
  const after = before.replace('answer = 2', 'answer = 3');
  expect(classify([{ path, lines: 2, before, after }], policy, web()).level).toBe('Medium');
});

it('treats a CSS module that can style a second page as global', { meta: { guards: ['R362.17'] } }, () => {
  const path = 'web/src/read/view.module.css';
  const run = (after: string) => classify([{ path, lines: 1, after }], policy, web()).level;
  expect(run('.view { color: navy }')).toBe('Small');
  expect(run('.view, body { color: navy }')).toBe('Medium');
  expect(run(':global(body) { color: navy }')).toBe('Medium');
  expect(run('@import "./more.css"; .view { color: navy }')).toBe('Medium');
});

it('rejects unparseable product code and a change that disables an existing test', { meta: { guards: ['R362.18'] } }, () => {
  const invalid = { path: 'backend/src/routes/new.ts', lines: 1, after: 'export const = 0;' };
  expect(classify([invalid], policy, web()).level).toBe('Large');
  const before = "it('checks', () => expect(1).toBe(1));";
  const disabled = { path: 'web/src/demo.test.ts', lines: 2, before, after: before.replace('it(', 'it.' + 'skip(') };
  expect(classify([disabled], policy, web()).level).toBe('Large');
});

it('makes evidence and verdicts Medium and deleted evidence or verdicts Large', { meta: { guards: ['R362.30'] } }, () => {
  expect(classify([{ path: 'qa/evidence/T10.yaml', lines: 2, before: 'a: 1\n', after: 'a: 2\n' }], policy, web()).level).toBe('Medium');
  expect(classify([{ path: 'qa/verdicts/T10.json', lines: 2, before: '{}\n', after: '{"a":1}\n' }], policy, web()).level).toBe('Medium');
  expect(classify([{ path: 'qa/evidence/T10.yaml', lines: 2, before: 'a: 1\n', after: undefined }], policy, web()).level).toBe('Large');
  expect(classify([{ path: 'qa/verdicts/T10.json', lines: 2, deleted: true }], policy, web()).level).toBe('Large');
});

it('makes additive new task entries in acceptance.yaml Medium and keeps any other edit Large', { meta: { guards: ['R362.31'] } }, () => {
  const path = 'tasks/acceptance.yaml';
  const before = 'T1: [A:unit]\n';
  const run = (after: string, removed = 0) => classify([{ path, lines: 1, before, after, removed }], policy, web()).level;
  expect(run('T1: [A:unit]\nT2:\n  - B:unit\n')).toBe('Medium');
  expect(run('T1: [A:unit, B:unit]\n', 1)).toBe('Large');
  expect(run('T2: [B:unit]\n', 1)).toBe('Large');
  expect(run('T1: [A:unit]\nT1: [B:unit]\n')).toBe('Large');
  expect(run('T1: [A:unit]\nT1: [A:unit]\n')).toBe('Large');
  expect(run('T1: [A:unit]\nT2: [B:bogus]\n')).toBe('Large');
  expect(run('T1: [A:unit]\nBAD: [B:unit]\n')).toBe('Large');
  expect(run('T1: [A:unit]\n: [broken\n')).toBe('Large');
  expect(run('T1: [A:unit]\n# note\n', 1)).toBe('Large');
  expect(classify([{ path, lines: 1, before, after: undefined, deleted: true }], policy, web()).level).toBe('Large');
});

it('catches focus and skip option flags in C7 and treats them as Large in blast classification', { meta: { guards: ['R362.33'] } }, () => {
  const path = 'web/src/demo.test.ts';
  const before = "it('keeps', () => expect(1).toBe(1));\n";
  const opt = (k: string, v = 'true') => `it('new', { ${k}: ${v} }, () => expect(2).toBe(2));`;
  for (const key of ['only', 'skip', 'todo', 'fails']) {
    const added = opt(key);
    expect(focusCheck.run([{ path, text: before + added }]), `C7 ${key}`).toHaveLength(1);
    expect(classify([{ path, lines: 1, before, after: before + added }], policy, web()).level, `existing ${key}`).toBe('Large');
    expect(classify([{ path, lines: 1, before: undefined, after: added }], policy, web()).level, `new ${key}`).toBe('Large');
  }
  expect(focusCheck.run([{ path, text: opt('only', 'false') }])).toEqual([]);
  expect(focusCheck.run([{ path, text: `const s = ${JSON.stringify(opt('only'))};` }])).toEqual([]);
  expect(classify([{ path, lines: 1, before, after: before + opt('only', 'false') }], policy, web()).level).toBe('Small');
});

it('treats CSS module composes-from declarations as Medium', { meta: { guards: ['R362.34'] } }, () => {
  const path = 'web/src/read/card.module.css';
  expect(classify([{ path, lines: 1, after: ".card { composes: base from './shared.module.css'; }" }], policy, web()).level).toBe('Medium');
  expect(classify([{ path, lines: 1, after: '.card { composes: globalBox from global; }' }], policy, web()).level).toBe('Medium');
});

it('escalates added or changed ts and vitest directives in an existing test to at least Medium', { meta: { guards: ['R362.35'] } }, () => {
  const path = 'web/src/view.test.ts';
  const base = "it('stays', () => expect(1).toBe(1));\n";
  for (const directive of ['@ts-nocheck', '@ts-expect-error', '@ts-ignore', '@vitest-environment node']) {
    expect(classify([{ path, lines: 1, before: base, after: `// ${directive}\n${base}` }], policy, web()).level, directive).toBe('Medium');
  }
  const envBefore = `// @vitest-environment jsdom\n${base}`;
  expect(classify([{ path, lines: 1, before: envBefore, after: `// @vitest-environment node\n${base}` }], policy, web()).level).toBe('Medium');
});

it('classifies backend test-config, trace images and video tasks as Large', { meta: { guards: ['R362.37'] } }, () => {
  const paths = ['backend/src/test-config.ts', 'backend/src/trace/images.ts', 'backend/src/video/tasks.ts'];
  expect(paths.map(p => level(p))).toEqual(['Large', 'Large', 'Large']);
});

const checkWrappedOption = (path: string, before: string, expr: string, c7Count: number) => {
  const added = `it('new', ${expr}, () => expect(2).toBe(2));`;
  expect(focusCheck.run([{ path, text: before + added }]), `C7 ${expr}`).toHaveLength(c7Count);
  expect(classify([{ path, lines: 1, before, after: before + added }], policy, web()).level, `level ${expr}`).toBe('Large');
};

it('treats non-plain test options as Large and reports flags through wrappers and inline spreads in C7', { meta: { guards: ['R362.40'] } }, () => {
  const path = 'web/src/demo.test.ts';
  const before = "it('keeps', () => expect(1).toBe(1));\n";
  checkWrappedOption(path, before, '{ ...{ only: true } }', 1);
  checkWrappedOption(path, before, '{ only: true } as const', 1);
  checkWrappedOption(path, before, '{ skip: true } satisfies Record<string, unknown>', 1);
  checkWrappedOption(path, before, '({ todo: true })', 1);
  checkWrappedOption(path, before, '{ ...({ fails: true } as const) }', 1);
  checkWrappedOption(path, before, '{ timeout: 1000 } as const', 0);
  checkWrappedOption(path, before, 'sharedOptions', 0);
  checkWrappedOption(path, before, '{ ...sharedOptions }', 0);
  const plain = `${before}it('ok', { timeout: 1000, only: false }, () => expect(2).toBe(2));`;
  expect(classify([{ path, lines: 1, before, after: plain }], policy, web()).level).toBe('Small');
  expect(focusCheck.run([{ path, text: plain }])).toEqual([]);
});

it('treats whitespace changes inside an existing test template as expectation changes', { meta: { guards: ['R362.62'] } }, () => {
  const path = 'web/src/template.test.ts';
  const before = "it('spacing', () => expect(value).toBe(`Hello  妈妈`));";
  expect(classify([{ path, lines: 2, before, after: before.replace('  妈妈', ' 妈妈') }], policy, web()).level).toBe('Medium');
});

it('requires an actual new key in an additive acceptance registry edit', { meta: { guards: ['R362.63'] } }, () => {
  const before = 'T1: [A:unit]\n';
  const path = 'tasks/acceptance.yaml';
  expect(classify([{ path, lines: 1, removed: 0, before, after: before + '# comment only\n' }], policy, web()).level).toBe('Large');
});
