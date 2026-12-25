import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { OffsiteError } from './offsite-errors.ts';
import { execAsync } from './offsite-exec.ts';
import type { OffsiteSettings } from './offsite-settings.ts';

export const MAX_OBJECT_BYTES = 4_500_000_000;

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

const baseCurlArgs = (opts: UploadOptions, maxTimeSec: number): string[] => [
  '--config', '-',
  '--silent', '--show-error',
  '--proto', '=https',
  '--max-redirs', '0',
  '--connect-timeout', '15',
  '--max-time', String(maxTimeSec),
  '--retry', '3',
  '--retry-delay', String(opts.retryDelaySec ?? 2),
  '--retry-connrefused',
  '--aws-sigv4', 'aws:amz:auto:s3',
  ...(opts.caCert ? ['--cacert', opts.caCert] : []),
  '--output', '/dev/null',
  '--write-out', '%{http_code}',
];

const objectUrlOf = (settings: OffsiteSettings, objectKey: string): string =>
  `${settings.endpoint}/${settings.bucket}/${objectKey}`;

const runCurl = (opts: UploadOptions, extraArgs: string[], config: string, timeoutMs: number) =>
  execAsync({
    bin: opts.curlBin ?? '/usr/bin/curl',
    args: [...baseCurlArgs(opts, Math.max(1, Math.floor(timeoutMs / 1000) - 30)), ...extraArgs],
    env: { PATH: '/usr/bin:/bin', HOME: opts.stageDir, LANG: 'C' },
    input: config,
    timeoutMs,
    signal: opts.signal,
    onSpawn: opts.onSpawn,
  });

const putObject = async (opts: UploadOptions, url: string, md5: string): Promise<void> => {
  const config = buildCurlConfig({ keyId: opts.settings.keyId, keySecret: opts.settings.keySecret, url, contentMd5: md5 });
  const res = await runCurl(opts, ['--upload-file', opts.filePath], config, 630_000);
  const http = parseHttpCode(res.stdout);
  if (res.status !== 0 || http < 200 || http >= 300) {
    throw new OffsiteError('upload', `upload failed (status ${http || 'err'})`);
  }
};

const verifyRemoteSize = async (opts: UploadOptions, url: string, expectedBytes: number): Promise<void> => {
  const headersPath = join(opts.stageDir, 'head.headers');
  const config = buildCurlConfig({ keyId: opts.settings.keyId, keySecret: opts.settings.keySecret, url });
  const res = await runCurl(opts, ['--head', '--dump-header', headersPath], config, 90_000);
  const http = parseHttpCode(res.stdout);
  if (res.status !== 0 || http < 200 || http >= 300) {
    throw new OffsiteError('check', `head check failed (status ${http || 'err'})`);
  }
  if (parseContentLength(readFileSync(headersPath, 'utf8')) !== expectedBytes) {
    throw new OffsiteError('check', 'remote length mismatch');
  }
};

export const uploadEncrypted = async (opts: UploadOptions): Promise<number> => {
  const size = statSync(opts.filePath).size;
  const limit = opts.maxObjectBytes ?? MAX_OBJECT_BYTES;
  if (size > limit) throw new OffsiteError('upload', 'encrypted file exceeds 4.5 GB limit');
  const md5 = await fileMd5Base64(opts.filePath);
  const url = objectUrlOf(opts.settings, opts.objectKey);
  await putObject(opts, url, md5);
  await verifyRemoteSize(opts, url, size);
  return size;
};
