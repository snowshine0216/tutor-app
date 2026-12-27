import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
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
