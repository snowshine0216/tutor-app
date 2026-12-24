import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { backupFileName } from '../../../deploy/src/backup';
import { COMMANDS } from '../../../deploy/src/commands';
import { ROOT, readRepo } from './files';

const sop = (): string => readRepo('docs/SOP-deploy.md');

const cliWords = (text: string): string[] =>
  [...text.matchAll(/src\/cli\.ts ([a-z]+)/g)].map((match) => match[1]!);

const backupNames = (text: string): string[] =>
  [...text.matchAll(/\b(?:tutor|phoenix)-\d{4}-\d{2}-\d{2}T\d+Z\.sqlite\b/g)].map((match) => match[0]);

const cliCalls = (text: string, file: string): string[][] =>
  [...text.matchAll(new RegExp(`${file} ([^\\n']+)`, 'g'))].map((match) => match[1]!.trim().split(/\s+/));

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

const restoreBlocks = (): string[] => {
  const section = sop().slice(sop().indexOf('## 12.'), sop().indexOf('## 13.'));
  return [...section.matchAll(/```bash\n([\s\S]*?)```/g)].map((match) => match[1] ?? '').filter((block) => block.includes('restore-cli'));
};

const stubFail = (fail: 'scp' | 'ssh'): { bin: string; log: string } => {
  const bin = mkdtempSync(join(tmpdir(), 'tutor-sop-stub-'));
  const log = join(bin, 'calls.log');
  writeFileSync(join(bin, 'ssh'), `#!/bin/bash\necho "ssh $*" >> "${log}"\n${fail === 'ssh' ? 'exit 1' : 'exit 0'}\n`);
  writeFileSync(join(bin, 'scp'), `#!/bin/bash\necho "scp $*" >> "${log}"\n${fail === 'scp' ? 'exit 1' : 'exit 0'}\n`);
  chmodSync(join(bin, 'ssh'), 0o755);
  chmodSync(join(bin, 'scp'), 0o755);
  return { bin, log };
};

it('a failing scp in the restore block never reaches restore-cli or resume', { meta: { guards: ['R279.4'] } }, () => {
  expect(restoreBlocks().length).toBeGreaterThan(0);
  restoreBlocks().forEach((block) => {
    const fail = block.includes('scp ') ? 'scp' : 'ssh';
    const { bin, log } = stubFail(fail);
    const ran = spawnSync('bash', ['-c', block.replaceAll('<server-ip>', 'example.test')], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
    const calls = spawnSync('cat', [log], { encoding: 'utf8' }).stdout;
    expect(ran.status).not.toBe(0);
    if (fail === 'scp') expect(calls).not.toMatch(/restore-cli/);
    expect(calls).not.toMatch(/resume/);
  });
  expect(ROOT).toBeTruthy();
});
