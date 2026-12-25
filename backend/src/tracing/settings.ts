// Phoenix tracing configuration and release commit detection (docs/SPEC-tracing.md §1–2).
type Env = Record<string, string | undefined>;

const TRACING_VARS = {
  url: 'PHOENIX_URL',
  apiKey: 'PHOENIX_API_KEY',
  project: 'PHOENIX_PROJECT',
} as const;

export type TracingConfig = {
  url: string;
  apiKey: string;
  project: string;
};

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const PROJECT_RE = /^[A-Za-z0-9_-]+$/;
const RELEASE_COMMIT_RE = /\/releases\/([a-f0-9]{40})(?:\/|$)/i;

const clean = (v: string | undefined) => (v && v.trim() ? v.trim() : undefined);

const parsePhoenixUrl = (raw: string): string => {
  let parsed: URL;
  try { parsed = new URL(raw); } catch {
    throw new Error(`Invalid ${TRACING_VARS.url}: must be an http:// loopback or https:// URL`);
  }
  const okScheme = parsed.protocol === 'https:' || (parsed.protocol === 'http:' && LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase()));
  if (!okScheme) throw new Error(`Invalid ${TRACING_VARS.url}: use http:// on a loopback host or https://`);
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error(`Invalid ${TRACING_VARS.url}: credentials, query strings and fragments are not allowed`);
  }
  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
};

const parsePhoenixProject = (raw: string): string => {
  if (!PROJECT_RE.test(raw)) {
    throw new Error(`Invalid ${TRACING_VARS.project}: use only letters, digits, - and _`);
  }
  return raw;
};

export const parseTracingConfig = (env: Env): TracingConfig | undefined => {
  const url = clean(env[TRACING_VARS.url]);
  const apiKey = clean(env[TRACING_VARS.apiKey]);
  const project = clean(env[TRACING_VARS.project]);
  const missing = [
    ...(url ? [] : [TRACING_VARS.url]),
    ...(apiKey ? [] : [TRACING_VARS.apiKey]),
    ...(project ? [] : [TRACING_VARS.project]),
  ];
  if (missing.length === 3) return undefined;
  if (missing.length > 0) throw new Error(`Missing ${missing.join(', ')} for tracing`);
  return { url: parsePhoenixUrl(url!), apiKey: apiKey!, project: parsePhoenixProject(project!) };
};

export const codeFromPath = (path: string): string =>
  RELEASE_COMMIT_RE.exec(path.replaceAll('\\', '/'))?.[1].toLowerCase() ?? 'dev';

export const currentCodeVersion = (entry = process.argv[1] ?? '', moduleUrl = import.meta.url): string => {
  const fromEntry = codeFromPath(entry);
  return fromEntry !== 'dev' ? fromEntry : codeFromPath(moduleUrl);
};
