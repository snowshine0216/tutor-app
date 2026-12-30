// Pure AWS SigV4 presigner & header signer for Cloudflare R2 (region='auto', service='s3'). Zero external deps.
import { createHash, createHmac } from 'node:crypto';
import type { DiaryMediaConfig } from './media-config';

const REGION = 'auto';
const SERVICE = 's3';
const ALGORITHM = 'AWS4-HMAC-SHA256';
const UNSIGNED_PAYLOAD = 'UNSIGNED-PAYLOAD';
export const EMPTY_SHA256 = createHash('sha256').update('').digest('hex');

type PresignInput = {
  method: 'PUT' | 'GET';
  key: string;
  expiresInSec: number;
  contentType?: string;
  contentLength?: number;
  now?: Date;
};

export type PresignResult = {
  url: string;
  headers: Record<string, string>;
};

type SignHeadersInput = {
  method: 'HEAD' | 'DELETE';
  key: string;
  now?: Date;
};

type SignedRequest = {
  url: string;
  headers: Record<string, string>;
};

const sha256Hex = (data: string | Buffer): string =>
  createHash('sha256').update(data).digest('hex');

const hmac = (key: string | Buffer, data: string): Buffer =>
  createHmac('sha256', key).update(data, 'utf8').digest();

const rfc3986 = (value: string): string =>
  encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

const encodeR2Path = (key: string): string =>
  key.split('/').map(rfc3986).join('/');

const amzDate = (now: Date): { long: string; short: string } => {
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { long: iso, short: iso.slice(0, 8) };
};

const credentialScope = (dateShort: string): string =>
  `${dateShort}/${REGION}/${SERVICE}/aws4_request`;

const deriveSigningKey = (secret: string, dateShort: string): Buffer => {
  const kDate = hmac(`AWS4${secret}`, dateShort);
  const kRegion = hmac(kDate, REGION);
  const kService = hmac(kRegion, SERVICE);
  return hmac(kService, 'aws4_request');
};

const asciiCmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export const canonicalQuery = (params: ReadonlyArray<readonly [string, string]>): string =>
  params
    .map(([k, v]) => [rfc3986(k), rfc3986(v)] as const)
    .sort((a, b) => (a[0] === b[0] ? asciiCmp(a[1], b[1]) : asciiCmp(a[0], b[0])))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');

const canonicalHeaders = (headers: Readonly<Record<string, string>>): { text: string; names: string } => {
  const pairs = Object.entries(headers)
    .map(([k, v]) => [k.toLowerCase(), v.trim().replace(/\s+/g, ' ')] as const)
    .sort((a, b) => a[0].localeCompare(b[0]));
  return {
    text: pairs.map(([k, v]) => `${k}:${v}\n`).join(''),
    names: pairs.map(([k]) => k).join(';'),
  };
};

export const computeSignature = (input: {
  secret: string;
  dateLong: string;
  dateShort: string;
  method: string;
  canonicalUri: string;
  query: string;
  headers: Readonly<Record<string, string>>;
  payloadHash: string;
}): { signature: string; signedHeaders: string; scope: string } => {
  const scope = credentialScope(input.dateShort);
  const ch = canonicalHeaders(input.headers);
  const canonical = [input.method, input.canonicalUri, input.query, ch.text, ch.names, input.payloadHash].join('\n');
  const stringToSign = [ALGORITHM, input.dateLong, scope, sha256Hex(canonical)].join('\n');
  const signature = hmac(deriveSigningKey(input.secret, input.dateShort), stringToSign).toString('hex');
  return { signature, signedHeaders: ch.names, scope };
};

const putSignedHeaders = (host: string, contentType?: string, contentLength?: number): Record<string, string> => ({
  host,
  ...(contentType ? { 'content-type': contentType } : {}),
  ...(contentLength !== undefined ? { 'content-length': String(contentLength) } : {}),
});

const presignQuery = (cfg: DiaryMediaConfig, date: { long: string; short: string }, expiresInSec: number, signedNames: string) =>
  canonicalQuery([
    ['X-Amz-Algorithm', ALGORITHM],
    ['X-Amz-Credential', `${cfg.keyId}/${credentialScope(date.short)}`],
    ['X-Amz-Date', date.long],
    ['X-Amz-Expires', String(expiresInSec)],
    ['X-Amz-SignedHeaders', signedNames],
  ]);

export const presignR2Url = (cfg: DiaryMediaConfig, input: PresignInput): PresignResult => {
  const endpoint = new URL(cfg.endpoint);
  const date = amzDate(input.now ?? new Date());
  const canonicalUri = `/${rfc3986(cfg.bucket)}/${encodeR2Path(input.key)}`;
  const signedMap = input.method === 'PUT' ? putSignedHeaders(endpoint.host, input.contentType, input.contentLength) : { host: endpoint.host };
  const query = presignQuery(cfg, date, input.expiresInSec, Object.keys(signedMap).sort().join(';'));
  const { signature } = computeSignature({
    secret: cfg.keySecret, dateLong: date.long, dateShort: date.short,
    method: input.method, canonicalUri, query, headers: signedMap, payloadHash: UNSIGNED_PAYLOAD,
  });
  const headers: Record<string, string> = input.method === 'PUT' && input.contentType ? { 'content-type': input.contentType } : {};
  return { url: `${endpoint.origin}${canonicalUri}?${query}&X-Amz-Signature=${signature}`, headers };
};

export const signR2Headers = (cfg: DiaryMediaConfig, input: SignHeadersInput): SignedRequest => {
  const endpoint = new URL(cfg.endpoint);
  const date = amzDate(input.now ?? new Date());
  const canonicalUri = `/${rfc3986(cfg.bucket)}/${encodeR2Path(input.key)}`;
  const headersToSign = {
    host: endpoint.host,
    'x-amz-content-sha256': EMPTY_SHA256,
    'x-amz-date': date.long,
  };
  const { signature, signedHeaders, scope } = computeSignature({
    secret: cfg.keySecret, dateLong: date.long, dateShort: date.short,
    method: input.method, canonicalUri, query: '', headers: headersToSign, payloadHash: EMPTY_SHA256,
  });
  const authorization = `${ALGORITHM} Credential=${cfg.keyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  return { url: `${endpoint.origin}${canonicalUri}`, headers: { ...headersToSign, authorization } };
};
