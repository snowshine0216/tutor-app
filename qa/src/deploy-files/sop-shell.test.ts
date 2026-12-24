import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { readRepo } from './files';
import '../deploy/test-timeout';

const blocks = (text: string): string[] => [...text.matchAll(/```bash\n([\s\S]*?)```/g)].map((match) => match[1]!);
const sop = readRepo('docs/SOP-deploy.md');
const substitute = (block: string): string =>
  block.replaceAll('<server-ip>', 'example.test').replaceAll('<family-email>', 'family@example.test').replaceAll('<base-domain>', 'example.test');

it('every SOP bash block passes bash syntax checking with placeholders filled in', { meta: { guards: ['R292.1'] } }, () => {
  expect(blocks(sop).length).toBeGreaterThan(0);
  for (const block of blocks(sop)) {
    const parsed = spawnSync('/bin/bash', ['-n'], { input: substitute(block), encoding: 'utf8' });
    expect(parsed.status, parsed.stderr).toBe(0);
  }
});

it('no SOP bash block exits the parent shell', { meta: { guards: ['R292.2'] } }, () => {
  for (const block of blocks(sop)) expect(block).not.toMatch(/\bexit\b/);
});

const bareLogin = /^\s*ssh root@<server-ip>\s*$/;

it('puts each interactive SSH login in a block by itself', { meta: { guards: ['R294.3'] } }, () => {
  const blocksWithLogin = blocks(sop).filter((block) => block.split('\n').some((line) => bareLogin.test(line)));
  expect(blocksWithLogin).toHaveLength(2);
  expect(blocksWithLogin.every((block) => bareLogin.test(block))).toBe(true);
});

it('uses ssh -n for each SOP command without stdin', { meta: { guards: ['R294.12'] } }, () => {
  const commands = blocks(sop).flatMap((block) => block.split('\n')).map((line) => line.trim()).filter((line) => /^ssh /.test(line));
  const fed = commands.filter((line) => line.includes('< "$env_copy"'));
  expect(fed).toHaveLength(1);
  expect(fed[0]).toMatch(/^ssh root@<server-ip> /);
  expect(commands.filter((line) => !bareLogin.test(line) && !fed.includes(line) && !line.startsWith('ssh -n '))).toEqual([]);
});

const host = 'root@example.test';
const node = '/opt/tutor/node/bin/node /opt/tutor/deployer/src';
const chosen = 'chosen.sqlite';
const cli = (word: string) => `ssh -n ${host} ${node}/cli.ts ${word}`;
const restore = (source: string, service: 'tutor' | 'phoenix') => {
  const live = service === 'tutor' ? 'tutor/data/tutor' : 'phoenix/phoenix';
  return `ssh -n ${host} ${node}/restore-cli.ts ${source} /var/lib/${live}.sqlite ${service}.service`;
};
const remove = (service: string) => `ssh -n ${host} rm -f /root/${service}-restore.sqlite`;
const copy = (dir: string, service: string) => `scp ${dir}/tutor-offserver/${service}/${chosen} ${host}:/root/${service}-restore.sqlite`;
const backupName = 'tutor-checked.sqlite';
const stat = `ssh -n ${host} chown -Rh tutor:tutor /var/lib/tutor/data && chmod 700 /var/lib/tutor/data && stat -c %s /var/lib/tutor/data/tutor.sqlite`;

const cases = (dir: string) => [
  { name: '3.3', find: 'backup-cli.ts', calls: ['mktemp -d', `node deploy/src/backup-cli.ts backend/data/tutor.sqlite ${dir}/backup 14`, `scp ${dir}/backup/${backupName} ${host}:/var/lib/tutor/data/tutor.sqlite`, stat] },
  { name: 'Tutor on server', find: '/var/backups/tutor/', calls: [cli('pause'), restore(`/var/backups/tutor/${chosen}`, 'tutor'), cli('resume')] },
  { name: 'Tutor from Mac', find: '/root/tutor-restore.sqlite', cleanup: remove('tutor'), calls: [cli('pause'), copy(dir, 'tutor'), restore('/root/tutor-restore.sqlite', 'tutor'), remove('tutor'), cli('resume')] },
  { name: 'Phoenix on server', find: '/var/backups/phoenix/', calls: [restore(`/var/backups/phoenix/${chosen}`, 'phoenix')] },
  { name: 'Phoenix from Mac', find: '/root/phoenix-restore.sqlite', cleanup: remove('phoenix'), calls: [copy(dir, 'phoenix'), restore('/root/phoenix-restore.sqlite', 'phoenix'), remove('phoenix')] },
];

const stub = `#!/bin/bash
call="\${0##*/} $*"
printf '%s\\n' "$call" >> "$SOP_DIR/calls"
[[ "$call" != "$FAIL_CALL" ]] || exit 17
case "\${0##*/}" in
  mktemp) printf '%s/backup\\n' "$SOP_DIR" ;;
  node) if [[ "$1" == deploy/src/backup-cli.ts ]]; then : > "$3/${backupName}"; fi ;;
esac
`;

const getBlock = (find: string): string => {
  const section = find === 'backup-cli.ts' ? sop.split('## 3.')[1]!.split('## 4.')[0]! : sop.split('## 12.')[1]!.split('## 13.')[0]!;
  const found = blocks(section).filter((block) => block.includes(find) && (block.includes('restore-cli.ts') || block.includes('backup-cli.ts')));
  expect(found).toHaveLength(1);
  return substitute(found[0]!);
};

const runBlock = (dir: string, block: string, failure: string): { status: number | null; calls: string[]; stderr: string } => {
  const log = join(dir, 'calls');
  rmSync(log, { force: true });
  const ran = spawnSync('/bin/bash', ['-c', `chosen=${chosen}\n${block}`], {
    cwd: dir, encoding: 'utf8', timeout: 5_000,
    env: { HOME: dir, PATH: dir, SOP_DIR: dir, FAIL_CALL: failure },
  });
  return { status: ran.status, calls: existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [], stderr: ran.stderr };
};

const casesInTemp = (test: (dir: string, fixture: ReturnType<typeof cases>[number]) => void): void => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor sop shell '));
  try {
    mkdirSync(join(dir, 'backup'));
    for (const name of ['mktemp', 'node', 'scp', 'ssh']) writeFileSync(join(dir, name), stub, { mode: 0o700 });
    for (const fixture of cases(dir)) test(dir, fixture);
  } finally { rmSync(dir, { recursive: true, force: true }); }
};

const updateCalls = (dir: string): string[] => [
  `node /opt/tutor/deployer/src/cli.ts pause`, `cd ${dir}/tutor-app`, 'git pull --ff-only',
  'bash deploy/install.sh', 'node /opt/tutor/deployer/src/cli.ts status', 'node /opt/tutor/deployer/src/cli.ts resume',
];

const tryUpdate = (dir: string, text: string, failure: string) => {
  const log = join(dir, 'calls');
  rmSync(log, { force: true });
  const result = spawnSync('/bin/zsh', ['-fc', `cd() { "$SOP_DIR/cd" "$@" && builtin cd "$@"; }\n${text}`], {
    cwd: dir, encoding: 'utf8', timeout: 5_000,
    env: { HOME: dir, PATH: dir, SOP_DIR: dir, FAIL_CALL: failure },
  });
  if (result.stderr) throw new Error(result.stderr);
  return { code: result.status, calls: existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [] };
};

it('runs the server update in zsh and stops at every failing step', { meta: { guards: ['R294.4'] } }, () => {
  const section = sop.split('## 8.')[1]!.split('## 9.')[0]!;
  const block = substitute(blocks(section).find((part) => part.includes('git pull'))!).replaceAll('/opt/tutor/node/bin/node', 'node');
  const dir = mkdtempSync(join(tmpdir(), 'tutor-sop-update-'));
  try {
    mkdirSync(join(dir, 'tutor-app'));
    for (const name of ['node', 'cd', 'git', 'bash', 'ssh']) writeFileSync(join(dir, name), stub, { mode: 0o700 });
    const calls = updateCalls(dir);
    const attempts = calls.map((call) => tryUpdate(dir, block, call));
    expect(attempts).toEqual(calls.map((_, index) => ({ code: 17, calls: calls.slice(0, index + 1) })));
    expect(tryUpdate(dir, block, '')).toEqual({ code: 0, calls });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

it('SOP 3.3 and all restore blocks run each command in order with resume last', { meta: { guards: ['R292.13'] } }, () => {
  const failures: string[] = [];
  casesInTemp((dir, fixture) => {
    const ran = runBlock(dir, getBlock(fixture.find), '');
    if (ran.status !== 0 || JSON.stringify(ran.calls) !== JSON.stringify(fixture.calls)) failures.push(`${fixture.name}: ${JSON.stringify(ran)}`);
  });
  expect(failures).toEqual([]);
});

it('SOP 3.3 and all restore blocks stop after each failed step except for cleanup', { meta: { guards: ['R292.14'] } }, () => {
  const failures: string[] = [];
  casesInTemp((dir, fixture) => {
    const block = getBlock(fixture.find);
    fixture.calls.forEach((failure, index) => {
      const reached = fixture.calls.slice(0, index + 1);
      const expected = fixture.cleanup && !reached.includes(fixture.cleanup) ? [...reached, fixture.cleanup] : reached;
      const ran = runBlock(dir, block, failure);
      if (!ran.status || JSON.stringify(ran.calls) !== JSON.stringify(expected)) failures.push(`${fixture.name}, failing ${failure}: ${JSON.stringify(ran)}`);
    });
  });
  expect(failures).toEqual([]);
});
