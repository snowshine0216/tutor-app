import { lstatSync, readFileSync } from 'node:fs';
import { OffsiteError } from './offsite-errors.ts';

export type OffsiteSettings = {
  endpoint: string;
  bucket: string;
  keyId: string;
  keySecret: string;
  recipient: string;
};

export type SettingsReadResult =
  | { kind: 'missing' }
  | { kind: 'ok'; settings: OffsiteSettings };

const REQUIRED = [
  'OFFSITE_ENDPOINT',
  'OFFSITE_BUCKET',
  'OFFSITE_KEY_ID',
  'OFFSITE_KEY_SECRET',
  'OFFSITE_RECIPIENT',
] as const;

type SettingName = (typeof REQUIRED)[number];

const hasLineBreak = (value: string): boolean => /[\r\n\0]/.test(value);

const parseLine = (line: string): [string, string] | null => {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  const eq = line.indexOf('=');
  if (eq <= 0) throw new OffsiteError('settings', 'malformed settings line');
  const key = line.slice(0, eq).trim();
  const value = line.slice(eq + 1);
  return [key, value];
};

const collectEntries = (text: string): Map<string, string> => {
  if (text.includes('\r') || text.includes('\0')) throw new OffsiteError('settings', 'line break or NUL rejected in settings');
  const map = new Map<string, string>();
  for (const line of text.split('\n')) {
    const parsed = parseLine(line);
    if (!parsed) continue;
    const [key, value] = parsed;
    if (map.has(key)) throw new OffsiteError('settings', `duplicate setting ${key}`);
    map.set(key, value);
  }
  return map;
};

const requireValue = (map: ReadonlyMap<string, string>, name: SettingName): string => {
  const value = map.get(name);
  if (value === undefined || !value.length) throw new OffsiteError('settings', `missing or empty ${name}`);
  if (hasLineBreak(value)) throw new OffsiteError('settings', `line break rejected in ${name}`);
  return value;
};

const parseEndpoint = (raw: string): string => {
  let url: URL;
  try { url = new URL(raw); } catch { throw new OffsiteError('settings', 'malformed OFFSITE_ENDPOINT'); }
  if (url.protocol !== 'https:') throw new OffsiteError('settings', 'OFFSITE_ENDPOINT must use https');
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new OffsiteError('settings', 'malformed OFFSITE_ENDPOINT');
  }
  return url.origin;
};

const parseBucket = (raw: string): string => {
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(raw)) {
    throw new OffsiteError('settings', 'malformed OFFSITE_BUCKET');
  }
  return raw;
};

const parseKeyId = (raw: string): string => {
  if (/[\s:]/.test(raw)) throw new OffsiteError('settings', 'malformed OFFSITE_KEY_ID');
  return raw;
};

const RECIPIENT_RE = /^(?:age1[023456789acdefghjklmnpqrstuvwxyz]{58}|age1pq1[023456789acdefghjklmnpqrstuvwxyz]{1952})$/;

const parseRecipient = (raw: string): string => {
  if (raw.startsWith('AGE-SECRET-KEY-')) throw new OffsiteError('settings', 'private key refused in OFFSITE_RECIPIENT');
  if (!RECIPIENT_RE.test(raw)) throw new OffsiteError('settings', 'malformed OFFSITE_RECIPIENT');
  return raw;
};

export const parseOffsiteSettings = (text: string): OffsiteSettings => {
  const map = collectEntries(text);
  return {
    endpoint: parseEndpoint(requireValue(map, 'OFFSITE_ENDPOINT')),
    bucket: parseBucket(requireValue(map, 'OFFSITE_BUCKET')),
    keyId: parseKeyId(requireValue(map, 'OFFSITE_KEY_ID')),
    keySecret: requireValue(map, 'OFFSITE_KEY_SECRET'),
    recipient: parseRecipient(requireValue(map, 'OFFSITE_RECIPIENT')),
  };
};

const assertSafeFile = (path: string, requireRootOwner: boolean): boolean => {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return false;
  if (!stat.isFile()) throw new OffsiteError('settings', 'refusing symlink or non-regular settings file');
  if (requireRootOwner && stat.uid !== 0) throw new OffsiteError('settings', 'settings file must be owned by root');
  if ((stat.mode & 0o077) !== 0) throw new OffsiteError('settings', 'settings file permissions must be 0600');
  return true;
};

export const readOffsiteSettings = (
  path: string,
  options?: { requireRootOwner?: boolean },
): SettingsReadResult => {
  const exists = assertSafeFile(path, options?.requireRootOwner ?? true);
  if (!exists) return { kind: 'missing' };
  const text = readFileSync(path, 'utf8');
  return { kind: 'ok', settings: parseOffsiteSettings(text) };
};
