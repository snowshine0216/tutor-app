import { fileURLToPath } from 'node:url';
import { parseTracingConfig, type TracingConfig } from './tracing/settings';
import { parseDiaryMediaConfig, type DiaryMediaConfig } from './diary/media-config';

type Env = Record<string, string | undefined>;
export type ProviderId = 'deepseek' | 'qwen' | 'doubao';

export const KEY_VARS: Record<ProviderId, string> = {
  deepseek: 'DEEPSEEK_API_KEY',
  qwen: 'DASHSCOPE_API_KEY',
  doubao: 'DOUBAO_API_KEY',
};

export type Config = {
  port: number;
  host: string;
  dataDir: string;
  dashscopeBaseUrl?: string;
  happywanWorkspaceId?: string;
  figuresEnabled: boolean; // FIGURES_ENABLED: the original-figure feature (T108), off unless explicitly 1 or true
  publicHost?: string;
  offsiteStatus?: string;
  tracing?: TracingConfig;
  diaryMedia?: DiaryMediaConfig;
  keys: Readonly<Record<ProviderId, string | undefined>>;
};

const DEFAULT_DATA_DIR = fileURLToPath(new URL('../data', import.meta.url));
/** Her app's own data folder: automated runs never write inside it (safety.ts, test-config.ts). */
export const LIVE_DATA_DIR = DEFAULT_DATA_DIR;
const clean = (v: string | undefined) => (v && v.trim() ? v.trim() : undefined);

const flag = (v: string | undefined): boolean => /^(1|true)$/i.test(v?.trim() ?? '');

const PUBLIC_HOST = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

const parsePublicHost = (raw: string | undefined): string | undefined => {
  const value = clean(raw);
  if (!value) return undefined;
  const host = value.toLowerCase();
  if (!PUBLIC_HOST.test(host)) throw new Error(`Invalid TUTOR_PUBLIC_HOST: use one hostname with a dot, no scheme, port, path, space or wildcard`);
  return host;
};

export const loadConfig = (env: Env): Config => ({
  port: Number(env.PORT ?? 8787),
  host: clean(env.HOST) ?? '127.0.0.1',
  dataDir: env.TUTOR_DATA_DIR ?? DEFAULT_DATA_DIR,
  dashscopeBaseUrl: clean(env.DASHSCOPE_BASE_URL),
  happywanWorkspaceId: clean(env.HAPPY_WAN_WORKSPACE_ID),
  figuresEnabled: flag(env.FIGURES_ENABLED),
  publicHost: parsePublicHost(env.TUTOR_PUBLIC_HOST),
  offsiteStatus: clean(env.TUTOR_OFFSITE_STATUS),
  tracing: parseTracingConfig(env),
  diaryMedia: parseDiaryMediaConfig(env),
  keys: {
    deepseek: clean(env[KEY_VARS.deepseek]),
    qwen: clean(env[KEY_VARS.qwen]),
    doubao: clean(env[KEY_VARS.doubao]),
  },
});

export type ProviderStatus = { available: true } | { available: false; missing: string };

export const providerStatus = (cfg: Config): Record<ProviderId, ProviderStatus> => {
  const one = (id: ProviderId): ProviderStatus =>
    cfg.keys[id] ? { available: true } : { available: false, missing: KEY_VARS[id] };
  return { deepseek: one('deepseek'), qwen: one('qwen'), doubao: one('doubao') };
};

export const requireKey = (cfg: Config, id: ProviderId): string => {
  const key = cfg.keys[id];
  if (!key) throw new Error(`Missing ${KEY_VARS[id]} in .env`);
  return key;
};
