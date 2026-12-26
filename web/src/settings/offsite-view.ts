import type { OffsiteStatus } from '../api';

export type OffsiteLoadState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'unset' }
  | { kind: 'loaded'; status: OffsiteStatus };

const SG_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Singapore',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export const formatSgTime = (iso: string): string => {
  const parts = Object.fromEntries(SG_FORMAT.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return `${parts.year}/${parts.month}/${parts.day} ${hour}:${parts.minute}`;
};

export const offsiteWarnings = (warning: OffsiteStatus['warning']): string[] => {
  const list: string[] = [];
  if (warning === 'database' || warning === 'both') list.push('备份超过 48 小时没有成功，请检查服务器。');
  if (warning === 'photos' || warning === 'both') list.push('照片备份超过 8 天没有成功，请检查服务器。');
  return list;
};

export const dateLabel = (entry: { at: string } | null): string => (entry ? formatSgTime(entry.at) : '暂无');
