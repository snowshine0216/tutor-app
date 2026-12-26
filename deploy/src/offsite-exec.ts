import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';

export type ExecCall = {
  bin: string;
  args: readonly string[];
  env: Readonly<Record<string, string>>;
  input?: string;
  timeoutMs: number;
  signal?: AbortSignal;
  onSpawn?: (bin: string, args: readonly string[]) => void;
};

export type ExecResult = { status: number; stdout: string; stderr: string; spawnError?: boolean };

const attachAbort = (signal: AbortSignal | undefined, kill: () => void): (() => void) => {
  if (!signal) return () => undefined;
  const onAbort = () => kill();
  if (signal.aborted) kill();
  else signal.addEventListener('abort', onAbort, { once: true });
  return () => signal.removeEventListener('abort', onAbort);
};

const collect = (child: ChildProcessWithoutNullStreams, onDone: (code: number, spawnError?: boolean) => void) => {
  const out: Buffer[] = [];
  const err: Buffer[] = [];
  child.stdin.on('error', () => undefined);
  child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
  child.stderr.on('data', (chunk: Buffer) => err.push(chunk));
  child.on('error', () => onDone(1, true));
  child.on('close', (code) => onDone(code ?? 1));
  return () => ({ stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8') });
};

export const execAsync = (call: ExecCall): Promise<ExecResult> =>
  new Promise((resolve) => {
    call.onSpawn?.(call.bin, call.args);
    const child = spawn(call.bin, [...call.args], { env: { ...call.env }, stdio: ['pipe', 'pipe', 'pipe'] });
    let done = false;
    const finish = (status: number, spawnError?: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      detach();
      resolve({ status, ...read(), ...(spawnError ? { spawnError } : {}) });
    };
    const read = collect(child, finish);
    const timer = setTimeout(() => { child.kill('SIGKILL'); finish(1); }, call.timeoutMs);
    const detach = attachAbort(call.signal, () => { child.kill('SIGTERM'); });
    if (!child.stdin.destroyed) child.stdin.end(call.input);
  });
