import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { OffsiteError } from './offsite-errors.ts';
import { execAsync } from './offsite-exec.ts';
import type { OffsiteSettings } from './offsite-settings.ts';

export const MAX_OBJECT_BYTES = 4_500_000_000;
const MAX_PUT_ATTEMPTS = 3;
const REFUSED_STATUSES = new Set([400, 401, 403]);

export type UploadOptions = {
  settings: OffsiteSettings;
  objectKey: string;
  filePath: string;
  stageDir: string;
  curlBin?: string;
  caCert?: string;
  maxObjectBytes?: number;
  retryDelaySec?: number;
  signal?: AbortSignal;
  onSpawn?: (bin: string, args: readonly string[]) => void;
};

export const escapeCurlValue = (value: string): string => {
  if (/[\r\n\0]/.test(value)) throw new OffsiteError('settings', 'line break rejected in curl config');
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
};

export const buildCurlConfig = (input: {
  keyId: string;
  keySecret: string;
  url: string;
  contentMd5?: string;
}): string => {
  const lines = [
    `user = "${escapeCurlValue(input.keyId)}:${escapeCurlValue(input.keySecret)}"`,
    `url = "${escapeCurlValue(input.url)}"`,
  ];
  if (input.contentMd5) lines.push(`header = "Content-MD5: ${escapeCurlValue(input.contentMd5)}"`);
  return `${lines.join('\n')}\n`;
};

const fileMd5Base64 = (filePath: string): Promise<string> =>
  new Promise((resolve, reject) => {
    const hash = createHash('md5');
    const stream = createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', () => reject(new OffsiteError('upload', 'cannot read encrypted file')));
    stream.on('end', () => resolve(hash.digest('base64')));
  });

const parseHttpCode = (stdout: string): number => {
  const code = Number(stdout.trim());
  return Number.isInteger(code) ? code : 0;
};

const parseContentLength = (headerText: string): number | null => {
  const blocks = headerText.split(/\r?\n\r?\n/).filter((part) => part.trim().length > 0);
  const last = blocks.at(-1) ?? '';
  const match = /^content-length:\s*(\d+)\s*$/im.exec(last);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
};

const baseCurlArgs = (opts: UploadOptions, maxTimeSec: number, withRetry: boolean): string[] => [
  '--config', '-',
  '--silent', '--show-error',
  '--proto', '=https',
  '--max-redirs', '0',
  '--connect-timeout', '15',
  '--max-time', String(maxTimeSec),
  ...(withRetry ? ['--retry', '3', '--retry-delay', String(opts.retryDelaySec ?? 2), '--retry-connrefused'] : []),
  '--aws-sigv4', 'aws:amz:auto:s3',
  ...(opts.caCert ? ['--cacert', opts.caCert] : []),
  '--output', '/dev/null',
  '--write-out', '%{http_code}',
];

const runCurl = (opts: UploadOptions, extraArgs: string[], config: string, timeoutMs: number, withRetry: boolean) =>
  execAsync({
    bin: opts.curlBin ?? '/usr/bin/curl',
    args: [...baseCurlArgs(opts, Math.max(1, Math.floor(timeoutMs / 1000) - 30), withRetry), ...extraArgs],
    env: { PATH: '/usr/bin:/bin', HOME: opts.stageDir, LANG: 'C' },
    input: config,
    timeoutMs,
    signal: opts.signal,
    onSpawn: opts.onSpawn,
  });

type ProbeResult =
  | { kind: 'found'; bytes: number | null }
  | { kind: 'absent' }
  | { kind: 'error'; status: number };

const probeRemote = async (opts: UploadOptions, url: string): Promise<ProbeResult> => {
  const headersPath = join(opts.stageDir, 'head.headers');
  const config = buildCurlConfig({ keyId: opts.settings.keyId, keySecret: opts.settings.keySecret, url });
  const res = await runCurl(opts, ['--head', '--dump-header', headersPath], config, 90_000, true);
  const http = parseHttpCode(res.stdout);
  if (http === 404) return { kind: 'absent' };
  if (res.status !== 0 || http < 200 || http >= 300) return { kind: 'error', status: http };
  return { kind: 'found', bytes: parseContentLength(readFileSync(headersPath, 'utf8')) };
};

const verifyRemoteSize = async (opts: UploadOptions, url: string, expectedBytes: number): Promise<void> => {
  const probe = await probeRemote(opts, url);
  if (probe.kind !== 'found') throw new OffsiteError('check', `head check failed (status ${probe.kind === 'absent' ? 404 : probe.status || 'err'})`);
  if (probe.bytes !== expectedBytes) throw new OffsiteError('check', 'remote length mismatch');
};

const delay = (ms: number, signal?: AbortSignal): Promise<void> => new Promise((resolve) => {
  if (ms <= 0 || signal?.aborted) { resolve(); return; }
  const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
  const onAbort = () => { clearTimeout(timer); resolve(); };
  signal?.addEventListener('abort', onAbort, { once: true });
});

const putOnce = async (opts: UploadOptions, url: string, md5: string) => {
  const config = buildCurlConfig({ keyId: opts.settings.keyId, keySecret: opts.settings.keySecret, url, contentMd5: md5 });
  const res = await runCurl(opts, ['--upload-file', opts.filePath], config, 630_000, false);
  if (res.spawnError) throw new OffsiteError('upload', 'curl unavailable');
  return { ok: res.status === 0 && parseHttpCode(res.stdout) >= 200 && parseHttpCode(res.stdout) < 300, http: parseHttpCode(res.stdout) };
};

const handleFailedPut = async (opts: UploadOptions, url: string, size: number, http: number): Promise<'done' | 'retry'> => {
  const probe = await probeRemote(opts, url);
  if (probe.kind === 'found') {
    if (probe.bytes === size) return 'done';
    throw new OffsiteError('check', 'remote length mismatch');
  }
  if (REFUSED_STATUSES.has(http)) throw new OffsiteError('upload', `upload refused (status ${http})`);
  if (probe.kind === 'absent') return 'retry';
  if (probe.status === 0) throw new OffsiteError('upload', `upload failed (status ${http || 'err'})`);
  throw new OffsiteError('check', `head check failed (status ${probe.status})`);
};

const uploadWithRecovery = async (opts: UploadOptions, url: string, md5: string, size: number): Promise<void> => {
  for (let attempt = 1; attempt <= MAX_PUT_ATTEMPTS; attempt += 1) {
    if (opts.signal?.aborted) throw new OffsiteError('upload', 'upload aborted');
    const res = await putOnce(opts, url, md5);
    if (res.ok) { await verifyRemoteSize(opts, url, size); return; }
    const action = await handleFailedPut(opts, url, size, res.http);
    if (action === 'done') return;
    if (attempt === MAX_PUT_ATTEMPTS) throw new OffsiteError('upload', `upload failed (status ${res.http || 'err'})`);
    await delay((opts.retryDelaySec ?? 2) * 1000, opts.signal);
  }
};

export const uploadEncrypted = async (opts: UploadOptions): Promise<number> => {
  const size = statSync(opts.filePath).size;
  if (size > (opts.maxObjectBytes ?? MAX_OBJECT_BYTES)) throw new OffsiteError('upload', 'encrypted file exceeds 4.5 GB limit');
  const md5 = await fileMd5Base64(opts.filePath);
  const url = `${opts.settings.endpoint}/${opts.settings.bucket}/${opts.objectKey}`;
  await uploadWithRecovery(opts, url, md5, size);
  return size;
};
