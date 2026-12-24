import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { backupFileName } from '../../../deploy/src/backup';
import { COMMANDS } from '../../../deploy/src/commands';
import { ROOT, readRepo } from './files';
import '../deploy/test-timeout';

const sop = (): string => readRepo('docs/SOP-deploy.md');

const cliWords = (text: string): string[] =>
  [...text.matchAll(/src\/cli\.ts ([a-z]+)/g)].map((match) => match[1]!);

const backupNames = (text: string): string[] =>
  [...text.matchAll(/\b(?:tutor|phoenix)-\d{4}-\d{2}-\d{2}T\d+Z\.sqlite\b/g)].map((match) => match[0]);

const argsAfterCli = (prefix: string, suffix: string): string[] => {
  const openQuote = prefix.replace(/'[^']*'|"[^"]*"/g, '').match(/['"]/)?.[0];
  const tail = openQuote ? suffix.split(openQuote)[0]! : suffix;
  const tokens = tail.match(/(?:[^\s'";|&]+|'[^']*'|"[^"]*")+|[;|&]/g) ?? [];
  const end = tokens.findIndex((token) => /^[;|&]$/.test(token));
  return end < 0 ? tokens : tokens.slice(0, end);
};

const cliCalls = (text: string, file: string): string[][] => text.split('\n').flatMap((line) =>
  [...line.matchAll(new RegExp(`${file}[ \\t]+`, 'g'))].map((match) =>
    argsAfterCli(line.slice(0, match.index), line.slice(match.index + match[0].length))));

it('every SOP deployer command is a real cli.ts word', { meta: { guards: ['R279.1'] } }, () => {
  expect(cliWords(sop()).filter((word) => !(COMMANDS as readonly string[]).includes(word))).toEqual([]);
  expect(cliWords(sop()).length).toBeGreaterThan(0);
});

it('every SOP backup example matches the real backup name function', { meta: { guards: ['R279.2'] } }, () => {
  const when = new Date('2026-12-24T03:30:00.000Z');
  expect(backupNames(sop()).length).toBeGreaterThan(0);
  backupNames(sop()).forEach((name) => {
    const source = name.startsWith('phoenix-') ? 'phoenix.sqlite' : 'tutor.sqlite';
    expect(name).toBe(backupFileName(source, when));
  });
});

it('every SOP backup-cli and restore-cli call has the real argument count', { meta: { guards: ['R279.3'] } }, () => {
  cliCalls(sop(), 'backup-cli\\.ts').forEach((args) => expect(args).toHaveLength(3));
  cliCalls(sop(), 'restore-cli\\.ts').forEach((args) => expect(args).toHaveLength(3));
});

it('the SOP argument parser stops at quotes and shell separators', { meta: { guards: ['R292.12'] } }, () => {
  const call = 'node deploy/src/backup-cli.ts source "$backup_dir" 14';
  const lines = [`${call} && scp copy dest`, `${call} | cat`, `${call}; echo done`, `${call}\necho done`,
    "ssh root@example.test 'node deploy/src/backup-cli.ts source dest 14' && echo done",
    'ssh root@example.test "node deploy/src/backup-cli.ts source dest 14" && echo done'];
  expect(lines.map((line) => cliCalls(line, 'backup-cli\\.ts')[0])).toEqual([
    ...Array.from({ length: 4 }, () => ['source', '"$backup_dir"', '14']),
    ['source', 'dest', '14'], ['source', 'dest', '14'],
  ]);
});

const restoreBlocks = (): string[] => {
  const section = sop().slice(sop().indexOf('## 12.'), sop().indexOf('## 13.'));
  return [...section.matchAll(/```bash\n([\s\S]*?)```/g)].map((match) => match[1] ?? '').filter((block) => block.includes('restore-cli'));
};

const stubFail = (fail: 'scp' | 'ssh'): { bin: string; log: string } => {
  const bin = mkdtempSync(join(tmpdir(), 'tutor-sop-stub-'));
  const log = join(bin, 'calls.log');
  for (const cmd of ['ssh', 'scp']) {
    writeFileSync(join(bin, cmd), `#!/bin/bash\necho "${cmd} $*" >> "$CALL_LOG"\nexit ${Number(cmd === fail)}\n`, { mode: 0o700 });
  }
  return { bin, log };
};

it('a failing scp in the restore block never reaches restore-cli or resume', { meta: { guards: ['R279.4'] } }, () => {
  expect(restoreBlocks().length).toBeGreaterThan(0);
  restoreBlocks().forEach((block) => {
    const fail = block.includes('scp ') ? 'scp' : 'ssh';
    const { bin, log } = stubFail(fail);
    try {
      const ran = spawnSync('/bin/bash', ['-c', block.replaceAll('<server-ip>', 'example.test')], {
        encoding: 'utf8', timeout: 5_000, env: { HOME: bin, PATH: bin, CALL_LOG: log },
      });
      const calls = existsSync(log) ? readFileSync(log, 'utf8') : '';
      expect(ran.status).not.toBe(0);
      if (fail === 'scp') expect(calls).not.toMatch(/restore-cli/);
      expect(calls).not.toMatch(/resume/);
    } finally { rmSync(bin, { recursive: true, force: true }); }
  });
  expect(ROOT).toBeTruthy();
});
