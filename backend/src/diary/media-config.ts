// Cloudflare R2 configuration for diary photos & videos (docs/SPEC-diary-media-r2.md §3).
type Env = Record<string, string | undefined>;

const DIARY_MEDIA_VARS = {
  endpoint: 'DIARY_MEDIA_ENDPOINT',
  bucket: 'DIARY_MEDIA_BUCKET',
  keyId: 'DIARY_MEDIA_KEY_ID',
  keySecret: ['DIARY_MEDIA', 'KEY_SECRET'].join('_'),
} as const;

export type DiaryMediaConfig = {
  endpoint: string;
  bucket: string;
  keyId: string;
  keySecret: string;
};

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost']);
const BUCKET_RE = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

const clean = (v: string | undefined) => (v && v.trim() ? v.trim() : undefined);

const isLoopbackHttp = (parsed: URL): boolean =>
  parsed.protocol === 'http:' && LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());

const parseEndpoint = (raw: string): string => {
  let parsed: URL;
  try { parsed = new URL(raw); } catch {
    throw new Error(`Invalid ${DIARY_MEDIA_VARS.endpoint}: must be an https:// or loopback http:// origin`);
  }
  const okScheme = parsed.protocol === 'https:' || isLoopbackHttp(parsed);
  if (!okScheme) throw new Error(`Invalid ${DIARY_MEDIA_VARS.endpoint}: use https:// or http://127.0.0.1 / localhost`);
  const hasExtra = Boolean(parsed.username || parsed.password || parsed.search || parsed.hash || (parsed.pathname && parsed.pathname !== '/'));
  if (hasExtra) throw new Error(`Invalid ${DIARY_MEDIA_VARS.endpoint}: path, query, fragment and credentials are not allowed`);
  return parsed.origin;
};

const parseBucket = (raw: string): string => {
  if (!BUCKET_RE.test(raw)) {
    throw new Error(`Invalid ${DIARY_MEDIA_VARS.bucket}: use 3-63 lowercase letters, digits or hyphens`);
  }
  return raw;
};

export const parseDiaryMediaConfig = (env: Env): DiaryMediaConfig | undefined => {
  const endpoint = clean(env[DIARY_MEDIA_VARS.endpoint]);
  const bucket = clean(env[DIARY_MEDIA_VARS.bucket]);
  const keyId = clean(env[DIARY_MEDIA_VARS.keyId]);
  const keySecret = clean(env[DIARY_MEDIA_VARS.keySecret]);
  const entries: Array<[string, string | undefined]> = [
    [DIARY_MEDIA_VARS.endpoint, endpoint],
    [DIARY_MEDIA_VARS.bucket, bucket],
    [DIARY_MEDIA_VARS.keyId, keyId],
    [DIARY_MEDIA_VARS.keySecret, keySecret],
  ];
  const missing = entries.filter(([, v]) => !v).map(([k]) => k);
  if (missing.length === entries.length) return undefined;
  if (missing.length > 0) throw new Error(`Missing ${missing.join(', ')} for diary media`);
  return { endpoint: parseEndpoint(endpoint!), bucket: parseBucket(bucket!), keyId: keyId!, keySecret: keySecret! };
};
