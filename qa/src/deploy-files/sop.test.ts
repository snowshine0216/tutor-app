import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { ROOT, readRepo } from './files';

const sop = (): string => readRepo('docs/SOP-deploy.md');

const repoPaths = (text: string): string[] => [...text.matchAll(/\bdeploy\/[A-Za-z0-9_./-]+/g)].map((m) => m[0]);

const serverPaths = (text: string): string[] =>
  [...text.matchAll(/\/(?:opt|etc|var)\/[A-Za-z0-9_./-]+/g)].map((m) => m[0].replace(/[/.]+$/, ''));

const commentOrQuote = /('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*|(?:^|[ \t;])#[^\n]*|^[ \t]*;[^\n]*/gm;

const withoutComments = (text: string): string => text.replace(commentOrQuote, (_match, quote?: string) => quote ?? '');

const installedFiles = (relative: string, extension: RegExp): string[] =>
  readdirSync(join(ROOT, relative)).filter((name) => extension.test(name)).map((name) => `${relative}/${name}`);

const deployText = (): string => {
  const src = installedFiles('deploy/src', /\.ts$/);
  const units = installedFiles('deploy/systemd', /\.(?:service|timer)$/);
  const installer = withoutComments(readRepo('deploy/install.sh'));
  const copiesDeployer = installer.includes('path_of /opt/tutor/deployer)') && installer.includes('cp -R "$HERE/src" "$next/"');
  const installedSrc = copiesDeployer ? src.map((path) => path.replace(/^deploy\//, '/opt/tutor/deployer/')) : [];
  return [installer, ...['deploy/install-lib.sh', ...src, ...units].map(readRepo), ...installedSrc].join('\n');
};

const activePaths = (source: string): ReadonlySet<string> => new Set(serverPaths(withoutComments(source)));

const usedPath = (active: ReadonlySet<string>, path: string): boolean => {
  const norm = path.replace(/\/+$/, '');
  return active.has(norm) || active.has(dirname(norm));
};

it('accepts tracked server paths and their immediate children with no help from comments', { meta: { guards: ['R292.7'] } }, () => {
  const paths = activePaths('install /etc/tutor\n# /var/comment/path\n// /opt/comment\nunit=/opt/tutor/current # /etc/comment\n/* /opt/block */\nconst x = 1;// /var/inline');
  expect(['/etc/tutor/', '/etc/tutor/tutor.env.new', '/opt/tutor/current'].map((path) => usedPath(paths, path))).toEqual([true, true, true]);
  expect(['/var/comment/path', '/opt/comment/file', '/etc/comment', '/opt/block', '/var/inline', '/etc/tut', '/etc/tutor/sub/file'].map((path) => usedPath(paths, path)))
    .toEqual([false, false, false, false, false, false, false]);
});

it('every deploy/ path in the SOP exists in the repository', () => {
  const missing = repoPaths(sop()).filter((path) => !existsSync(join(ROOT, path)));
  expect(missing).toEqual([]);
  expect(sop()).toContain('deploy/src/cli.ts');
  expect(sop()).toContain('deploy/src/backup-cli.ts');
  expect(sop()).toContain('deploy/src/restore-cli.ts');
});

it('each managed server path in the SOP or its parent is used by the deployment files', () => {
  const paths = activePaths(deployText());
  expect(serverPaths(sop()).filter((path) => !usedPath(paths, path))).toEqual([]);
});

it('the SOP uses the parent placeholders and names the required operations', () => {
  const text = sop();
  expect(text).toContain('<server-ip>');
  expect(text).toContain('<family-email>');
  expect(text).toMatch(/Protect with Access/);
  expect(text).toMatch(/pause/);
  expect(text).toMatch(/rollback/);
});
