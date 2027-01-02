// Verification helpers for the offline fake R2 server (SigV4 + HTTP Range parsing).
import type { IncomingMessage } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { EMPTY_SHA256, canonicalQuery, computeSignature } from './r2-sign';

const safeHexEq = (a: string, b: string): boolean => {
  if (a.length !== b.length || !/^[a-f0-9]+$/i.test(a) || !/^[a-f0-9]+$/i.test(b)) return false;
  return timingSafeEqual(Buffer.from(a.toLowerCase(), 'hex'), Buffer.from(b.toLowerCase(), 'hex'));
};

const parseAmzDateMs = (raw: string): number => {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(raw);
  if (!m) return NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]));
};

const headerMap = (req: IncomingMessage, names: readonly string[]): Record<string, string> | null => {
  const out: Record<string, string> = {};
  for (const name of names) {
    const val = req.headers[name];
    if (typeof val !== 'string') return null;
    out[name] = val;
  }
  return out;
};

export const verifyPresigned = (req: IncomingMessage, url: URL, keySecret: string, keyId: string, nowMs: number): boolean => {
  const sig = url.searchParams.get('X-Amz-Signature') ?? '';
  const dateLong = url.searchParams.get('X-Amz-Date') ?? '';
  const expires = Number(url.searchParams.get('X-Amz-Expires') ?? '');
  const cred = url.searchParams.get('X-Amz-Credential') ?? '';
  const signedList = (url.searchParams.get('X-Amz-SignedHeaders') ?? '').split(';').filter(Boolean);
  if (!sig || !dateLong || !Number.isFinite(expires) || expires <= 0 || !cred.startsWith(`${keyId}/`)) return false;
  const signedMs = parseAmzDateMs(dateLong);
  if (!Number.isFinite(signedMs) || nowMs > signedMs + expires * 1000) return false;
  const headers = headerMap(req, signedList);
  if (!headers) return false;
  const params = [...url.searchParams.entries()].filter(([k]) => k !== 'X-Amz-Signature');
  const { signature } = computeSignature({
    secret: keySecret, dateLong, dateShort: dateLong.slice(0, 8), method: req.method ?? 'GET',
    canonicalUri: url.pathname, query: canonicalQuery(params), headers, payloadHash: 'UNSIGNED-PAYLOAD',
  });
  return safeHexEq(signature, sig);
};

export const verifyAuthHeader = (req: IncomingMessage, url: URL, keySecret: string, keyId: string): boolean => {
  const auth = req.headers.authorization ?? '';
  const m = /^AWS4-HMAC-SHA256 Credential=([^,]+),\s*SignedHeaders=([^,]+),\s*Signature=([a-f0-9]+)$/i.exec(auth);
  if (!m || !m[1].startsWith(`${keyId}/`)) return false;
  const dateLong = String(req.headers['x-amz-date'] ?? '');
  const headers = headerMap(req, m[2].split(';').filter(Boolean));
  if (!dateLong || !headers) return false;
  const { signature } = computeSignature({
    secret: keySecret, dateLong, dateShort: dateLong.slice(0, 8), method: req.method ?? 'HEAD',
    canonicalUri: url.pathname, query: '', headers, payloadHash: String(req.headers['x-amz-content-sha256'] ?? EMPTY_SHA256),
  });
  return safeHexEq(signature, m[3]);
};

export const parseByteRange = (header: string, total: number): [number, number] | 'invalid' => {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return 'invalid';
  const start = m[1] === '' ? Math.max(0, total - Number(m[2])) : Number(m[1]);
  const end = m[2] === '' ? total - 1 : Math.min(total - 1, Number(m[2]));
  if (!Number.isInteger(start) || !Number.isInteger(end) || start > end || start >= total) return 'invalid';
  return [start, end];
};
