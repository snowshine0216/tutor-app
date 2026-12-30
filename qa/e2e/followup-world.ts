import { fork, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const stop = async (child: ChildProcess) => {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  const deadline = setTimeout(() => child.kill('SIGKILL'), 3_000);
  child.kill('SIGTERM');
  try { await exited; } finally { clearTimeout(deadline); }
};

export const startFollowupOff = async (seed?: 'explanation-pages' | 'check-talk-voice' | 'read-understand-voice') => {
  const child = fork(fileURLToPath(new URL('./followup-server.ts', import.meta.url)), seed ? [seed] : [], { execArgv: ['--import', 'tsx'] });
  try {
    const [url] = await once(child, 'message', { signal: AbortSignal.timeout(15_000) });
    if (typeof url !== 'string') throw new Error('J19 did not receive a server URL');
    return { url, close: () => stop(child) };
  } catch (error) { await stop(child); throw error; }
};
