import { expect, it } from 'vitest';
import { readRepo } from './files';

it('rehearse.sh covers a missing restore, git cache damage and an empty state file', { meta: { guards: ['R291.1'] } }, () => {
  const script = readRepo('deploy/rehearse.sh');
  expect(script).toMatch(/missing.*restore|restore.*missing/i);
  expect(script).toMatch(/index\.lock/);
  expect(script).toMatch(/refs\/heads\/main/);
  expect(script).toMatch(/state\.json/);
  expect(script).toMatch(/manual_rollback_keeps_rows\(\) \{[\s\S]*echo "manual rollback keeps newest rows"\n\}/);
});
