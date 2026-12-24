import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { readRepo } from './files';
import '../deploy/test-timeout';

const sop = (): string => readRepo('docs/SOP-deploy.md');
const section = (from: string, to: string): string => sop().slice(sop().indexOf(from), sop().indexOf(to));
const blocks = (text: string): string[] => [...text.matchAll(/```bash\n([\s\S]*?)```/g)].map((match) => match[1] ?? '');

const envBlock = (): string => blocks(section('## 3.', '## 4.')).find((block) => block.includes('TUTOR_PUBLIC_HOST')) ?? '';

const stubSsh = (root: string): string => {
  const bin = mkdtempSync(join(tmpdir(), 'tutor-sop-ssh-'));
  writeFileSync(join(bin, 'ssh'), `#!/bin/bash\ncmd=""\nfor cmd; do :; done\ncmd=\${cmd//\\/etc\\/tutor/${root}\\/etc\\/tutor}\nbash -c "$cmd"\n`);
  chmodSync(join(bin, 'ssh'), 0o755);
  return bin;
};

const runEnvCase = (newline: boolean, host: boolean): void => {
  const mac = mkdtempSync(join(tmpdir(), 'tutor-sop-mac-'));
  const server = mkdtempSync(join(tmpdir(), 'tutor-sop-srv-'));
  mkdirSync(join(server, 'etc', 'tutor'), { recursive: true });
  const lines = ['DOUBAO_API_KEY=keep-me', ...(host ? ['TUTOR_PUBLIC_HOST=old.example.com'] : []), 'DEEPSEEK_API_KEY=also-keep'];
  const text = `${lines.join('\n')}${newline ? '\n' : ''}`;
  writeFileSync(join(mac, '.env'), text);
  const ran = spawnSync('bash', ['-c', envBlock().replaceAll('<server-ip>', 'example.test').replaceAll('<base-domain>', 'example.test')], {
    cwd: mac, encoding: 'utf8', env: { ...process.env, PATH: `${stubSsh(server)}:${process.env.PATH}` },
  });
  expect(ran.status).toBe(0);
  expect(readFileSync(join(mac, '.env'), 'utf8')).toBe(text);
  const written = readFileSync(join(server, 'etc', 'tutor', 'tutor.env'), 'utf8');
  expect(statSync(join(server, 'etc', 'tutor', 'tutor.env')).mode & 0o777).toBe(0o600);
  expect(written).toContain('TUTOR_PUBLIC_HOST=tutor.example.test');
  expect(written).toContain('DOUBAO_API_KEY=keep-me');
  expect(written).toContain('DEEPSEEK_API_KEY=also-keep');
  expect(written.split('\n').filter((line) => line.startsWith('TUTOR_PUBLIC_HOST=')).length).toBe(1);
};

it('the SOP 3.4 env copy keeps keys intact with or without a final newline', { meta: { guards: ['R290.1'] } }, () => {
  const block = envBlock();
  expect(block).toMatch(/tutor\.env\.new/);
  expect(block).toMatch(/\bmv\b/);
  expect(block).not.toMatch(/&&[^\n]*\|\|/);
  [true, false].forEach((newline) => [true, false].forEach((host) => runEnvCase(newline, host)));
});

it('the SOP 3.3 copy is joined and prints the copied database size', { meta: { guards: ['R290.2'] } }, () => {
  const block = blocks(section('## 3.', '## 4.')).find((item) => item.includes('backup-cli.ts')) ?? '';
  expect(block).toMatch(/&&/);
  expect(block).toMatch(/stat .*tutor\.sqlite|wc -c .*tutor\.sqlite|ls -l .*tutor\.sqlite/);
  expect(section('## 3.', '## 4.')).toMatch(/go on only if|only if that line/i);
});

it('the SOP restore lists server or Mac copies, stages under /root, and stays paused on failure', { meta: { guards: ['R290.3'] } }, () => {
  const restore = section('## 12.', '## 13.');
  expect(restore).toMatch(/ls -1 \/var\/backups\/tutor/);
  expect(restore).toMatch(/tutor-offserver\/tutor/);
  expect(restore).toMatch(/\/root\/tutor-restore\.sqlite/);
  expect(restore).toMatch(/\/root\/phoenix-restore\.sqlite/);
  expect(restore).not.toMatch(/\/tmp\/tutor-restore\.sqlite/);
  expect(restore).toMatch(/stay paused|deploys stay paused|remain paused/i);
  expect(blocks(restore).some((block) => /^chosen=/m.test(block.trim()) && !block.includes('restore-cli'))).toBe(true);
});

it('the SOP says repo.git is only a cache and how to resume after unreadable state', { meta: { guards: ['R290.4'] } }, () => {
  const wrong = sop().split('## 17.')[1] ?? '';
  expect(wrong).toMatch(/repo\.git/);
  expect(wrong).toMatch(/cache/i);
  expect(wrong).toMatch(/state\.json was unreadable/);
  expect(wrong).toMatch(/resume/);
});
