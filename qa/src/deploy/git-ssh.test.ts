import { describe, expect, it } from 'vitest';
import { DEFAULT_UPSTREAM, fetchMain, gitEnv, gitSshCommand } from '../../../deploy/src/git';
import { productionIo } from '../../../deploy/src/production';

describe('git upstream and deploy key', () => {
  it('defaults the upstream to the public GitHub repository', () => {
    expect(DEFAULT_UPSTREAM).toBe('git@github.com:snowshine0216/tutor-app.git');
    expect(productionIo().upstream).toBe(DEFAULT_UPSTREAM);
  });

  it('gives git an SSH command that uses only the deploy key', () => {
    const cmd = gitSshCommand();
    expect(cmd).toContain('-i /etc/tutor/deploy_key');
    expect(cmd).toContain('IdentitiesOnly=yes');
    expect(cmd).toContain('BatchMode=yes');
    expect(cmd).toContain('UserKnownHostsFile=/etc/tutor/known_hosts');
    expect(cmd).toContain('StrictHostKeyChecking=yes');
    expect(cmd).toMatch(/ConnectTimeout=\d+/);
    expect(gitEnv().GIT_SSH_COMMAND).toBe(cmd);
  });

  it('passes the deploy-key environment and a timeout to every git fetch', () => {
    const seen: { env: Record<string, string>; timeout: number }[] = [];
    const spawn = (_args: readonly string[], opts: { env: Record<string, string>; timeout: number }) => {
      seen.push(opts);
      return { status: 0, stdout: 'abc123\n', stderr: '' };
    };
    fetchMain({ repoGit: '/tmp/missing-tutor-repo.git' } as never, DEFAULT_UPSTREAM, spawn);
    expect(seen.length).toBeGreaterThan(0);
    seen.forEach((call) => {
      expect(call.env.GIT_SSH_COMMAND).toBe(gitSshCommand());
      expect(call.timeout).toBeGreaterThan(0);
    });
  });
});
