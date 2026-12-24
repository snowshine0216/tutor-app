import { expect, it } from 'vitest';
import { hasAll, readRepo } from './files';

const ENV = [
  'PHOENIX_HOST=127.0.0.1', 'PHOENIX_PORT=6006', 'PHOENIX_GRPC_PORT=4319',
  'PHOENIX_SQL_DATABASE_URL=sqlite:////var/lib/phoenix/phoenix.sqlite',
  'PHOENIX_WORKING_DIR=/var/lib/phoenix', 'PHOENIX_ENABLE_AUTH=true',
  'PHOENIX_USE_SECURE_COOKIES=true', 'PHOENIX_CSRF_TRUSTED_ORIGINS=https://phoenix.example.com',
  'PHOENIX_ROOT_URL=https://phoenix.example.com', 'PHOENIX_TELEMETRY_ENABLED=false',
  'PHOENIX_ALLOW_EXTERNAL_RESOURCES=false', 'PHOENIX_DEFAULT_RETENTION_POLICY_DAYS=90',
  'PHOENIX_SECRET=', 'PHOENIX_DEFAULT_ADMIN_INITIAL_PASSWORD=',
];

it('phoenix.service runs as phoenix on loopback with MemoryMax 2G and no tutor dependency', () => {
  const unit = readRepo('deploy/systemd/phoenix.service');
  expect(hasAll(unit, [
    'User=phoenix', 'EnvironmentFile=/etc/phoenix/phoenix.env', 'MemoryMax=2G', 'RestartSec=3',
    'ExecStart=/usr/bin/env PHOENIX_HOST=127.0.0.1 PHOENIX_PORT=6006 PHOENIX_GRPC_PORT=4319 /opt/phoenix/venv/bin/phoenix serve',
    'WorkingDirectory=/var/lib/phoenix',
    'NoNewPrivileges=true', 'ProtectSystem=strict', 'ProtectHome=true', 'PrivateTmp=true', 'UMask=0077',
    'ReadWritePaths=/var/lib/phoenix',
  ])).toEqual([]);
  expect(unit).not.toMatch(/tutor\.service|Requires=|After=tutor|BindsTo=/);
});

it('phoenix-backup.service copies phoenix.sqlite at 03:30 Singapore and keeps 14 days', () => {
  const service = readRepo('deploy/systemd/phoenix-backup.service');
  const timer = readRepo('deploy/systemd/phoenix-backup.timer');
  const start = 'ExecStart=/opt/tutor/node/bin/node /opt/tutor/deployer/src/backup-cli.ts /var/lib/phoenix/phoenix.sqlite /var/backups/phoenix 14';
  expect(hasAll(service, [start])).toEqual([]);
  expect(hasAll(timer, ['OnCalendar=*-*-* 03:30:00 Asia/Singapore'])).toEqual([]);
});

it('phoenix.env.example holds the spec 7 addresses, auth, retention and empty secrets', () => {
  const env = readRepo('deploy/env/phoenix.env.example');
  expect(hasAll(env, ENV)).toEqual([]);
  expect(env).not.toMatch(/API_KEY|OPENAI|DEEPSEEK|DASHSCOPE|DOUBAO/);
});

it('phoenix requirements pin arize-phoenix 23.2.0 with hashes for linux x86_64', () => {
  const req = readRepo('deploy/phoenix/requirements.txt');
  const pins = req.split('\n').filter((line) => /^[A-Za-z0-9_.-]+==/.test(line));
  expect(req).toContain('arize-phoenix==23.2.0');
  expect(req).toContain('--hash=sha256:47a4253d0c080752a59e3a602874b029cf3f5c8566c4226b67f8abcb5dff944b');
  expect(pins.length).toBeGreaterThan(1);
  expect(pins.every((pin) => req.includes(`${pin}\n    --hash=sha256:`))).toBe(true);
});
