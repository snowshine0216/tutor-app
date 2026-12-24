import { expect, it } from 'vitest';
import { hasAll, readRepo } from './files';

const TUTOR = [
  'User=tutor', 'WorkingDirectory=/opt/tutor/current/backend',
  'ExecStart=/usr/bin/env HOST=127.0.0.1 PORT=8787 TUTOR_DATA_DIR=/var/lib/tutor/data NODE_ENV=production TZ=Asia/Singapore',
  'Environment=NODE_ENV=production', 'Environment=HOST=127.0.0.1', 'Environment=PORT=8787',
  'Environment=TZ=Asia/Singapore', 'Environment=TUTOR_DATA_DIR=/var/lib/tutor/data',
  'EnvironmentFile=/etc/tutor/tutor.env', 'Restart=on-failure', 'RestartSec=3',
  'NoNewPrivileges=true', 'ProtectSystem=strict', 'ProtectHome=true', 'PrivateTmp=true', 'UMask=0077',
  'ReadWritePaths=/var/lib/tutor/data',
];

it('tutor.service holds the spec 6 user, loopback bind, data dir and hardening', () => {
  expect(hasAll(readRepo('deploy/systemd/tutor.service'), TUTOR)).toEqual([]);
});

it('tutor-deploy.service runs the installed deployer as root every minute', () => {
  const service = readRepo('deploy/systemd/tutor-deploy.service');
  const timer = readRepo('deploy/systemd/tutor-deploy.timer');
  expect(hasAll(service, ['ExecStart=/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts run'])).toEqual([]);
  expect(hasAll(timer, ['OnCalendar=*:0/1', 'Persistent=true'])).toEqual([]);
});

it('tutor-backup.service copies tutor.sqlite at 03:30 Singapore and keeps 14 days', () => {
  const service = readRepo('deploy/systemd/tutor-backup.service');
  const timer = readRepo('deploy/systemd/tutor-backup.timer');
  const start = 'ExecStart=/opt/tutor/node/bin/node /opt/tutor/deployer/src/backup-cli.ts /var/lib/tutor/data/tutor.sqlite /var/backups/tutor 14';
  expect(hasAll(service, [start])).toEqual([]);
  expect(hasAll(timer, ['OnCalendar=*-*-* 03:30:00 Asia/Singapore', 'Persistent=true'])).toEqual([]);
});

it('tutor.env.example names the public host and empty provider keys', () => {
  const env = readRepo('deploy/env/tutor.env.example');
  expect(hasAll(env, ['TUTOR_PUBLIC_HOST=tutor.example.com', 'DOUBAO_API_KEY=', 'DEEPSEEK_API_KEY=', 'DASHSCOPE_API_KEY='])).toEqual([]);
});
