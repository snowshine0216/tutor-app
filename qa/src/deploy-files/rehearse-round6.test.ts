import { expect, it } from 'vitest';
import { readRepo } from './files';

it('rehearse.sh records the resolved release only on start and clears it on stop', { meta: { guards: ['R293.1'] } }, () => {
  const script = readRepo('deploy/rehearse.sh');
  expect(script).toContain('shafile=/run/tutor-rehearse.sha');
  expect(script).toMatch(/stop\)[\s\S]*?rm -f "\$pidfile" "\$shafile"\n/);
  expect(script).toMatch(/start\)[\s\S]*?alive && continue[\s\S]*?echo \$! > "\$pidfile"\n\s*basename "\$\(dirname "\$\(readlink -f "\$work"\)"\)" > "\$shafile"/);
  expect(script).toContain('running_sha() { cat /run/tutor-rehearse.sha; }');
});

it('rehearse.sh covers a missing restore, git cache damage and an empty state file', { meta: { guards: ['R291.1'] } }, () => {
  const script = readRepo('deploy/rehearse.sh');
  expect(script).toMatch(/missing.*restore|restore.*missing/i);
  expect(script).toMatch(/index\.lock/);
  expect(script).toMatch(/refs\/heads\/main/);
  expect(script).toMatch(/state\.json/);
  expect(script).toMatch(/manual_rollback_keeps_rows\(\) \{[\s\S]*echo "manual rollback keeps newest rows"\n\}/);
});
