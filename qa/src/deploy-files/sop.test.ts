import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { ROOT, readRepo } from './files';

const sop = (): string => readRepo('docs/SOP-deploy.md');

const deployText = (): string => {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      return entry.isDirectory() ? walk(path) : [readFileSync(path, 'utf8')];
    });
  return walk(join(ROOT, 'deploy')).join('\n');
};

const repoPaths = (text: string): string[] => [...text.matchAll(/\bdeploy\/[A-Za-z0-9_./-]+/g)].map((m) => m[0]);

const serverPaths = (text: string): string[] =>
  [...text.matchAll(/\/(?:opt|etc|var)\/[A-Za-z0-9_./-]+/g)].map((m) => m[0].replace(/[.,;:]+$/, ''));

it('every deploy/ path in the SOP exists in the repository', () => {
  const missing = repoPaths(sop()).filter((path) => !existsSync(join(ROOT, path)));
  expect(missing).toEqual([]);
  expect(sop()).toContain('deploy/src/cli.ts');
  expect(sop()).toContain('deploy/src/backup-cli.ts');
  expect(sop()).toContain('deploy/src/restore-cli.ts');
});

it('every server path in the SOP appears in a file under deploy/', () => {
  const files = deployText();
  expect(serverPaths(sop()).filter((path) => !files.includes(path))).toEqual([]);
});

it('the SOP uses the parent placeholders and names the required operations', () => {
  const text = sop();
  expect(text).toContain('<server-ip>');
  expect(text).toContain('<family-email>');
  expect(text).toMatch(/Protect with Access/);
  expect(text).toMatch(/pause/);
  expect(text).toMatch(/rollback/);
});
