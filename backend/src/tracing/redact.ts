// Redacts every configured API key (at least 8 chars) and private learner notes, and ensures well-formed UTF-16 strings.
import { learnerNoteLine } from '@tutor/shared';
import type { Config } from '../config';

const MIN_SECRET_LEN = 8;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const notePrefix = (lang: 'en' | 'zh') => escapeRe(learnerNoteLine('X', lang).replace('"X"', ''));
const NOTE_LINE_RE = new RegExp(`(${notePrefix('en')}|${notePrefix('zh')})"(?:\\\\.|[^"\\\\])*(?:"|\\\\?$)`, 'g');

export const collectSecrets = (cfg: Pick<Config, 'keys' | 'tracing' | 'diaryMedia'>): string[] =>
  [...new Set([...Object.values(cfg.keys), cfg.tracing?.apiKey, cfg.diaryMedia?.keySecret])]
    .filter((v): v is string => typeof v === 'string' && v.length >= MIN_SECRET_LEN)
    .sort((a, b) => b.length - a.length);

const redactText = (text: string, secrets: readonly string[]): string =>
  secrets.reduce((s, secret) => s.replaceAll(secret, '[redacted]'), text)
    .replace(NOTE_LINE_RE, '$1"[redacted]"')
    .toWellFormed();

export const redactValue = <T>(value: T, secrets: readonly string[]): T => {
  if (typeof value === 'string') return redactText(value, secrets) as T;
  if (Array.isArray(value)) return value.map((item) => redactValue(item, secrets)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, redactValue(v, secrets)]),
    ) as T;
  }
  return value;
};
