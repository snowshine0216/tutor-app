import { ApiError } from '../api';

const PROFILE_FIELDS = new Set(['grade', 'age', 'textbook', 'learnerNote']);
const HAN = /[\u4e00-\u9fff]/;

const fieldsOf = (e: unknown): Record<string, string> | undefined =>
  (e instanceof ApiError ? (e.body as { fields?: Record<string, string> }).fields : undefined);

const profileChinese = (entries: readonly [string, string][]) =>
  entries.length > 0 && entries.every(([key, msg]) => PROFILE_FIELDS.has(key) && HAN.test(msg));

export const saveErrorText = (e: unknown): string => {
  const fields = fieldsOf(e);
  if (!fields) return '保存失败';
  const entries = Object.entries(fields);
  return profileChinese(entries) ? entries.map(([, msg]) => msg).join('；') : `没保存：${Object.keys(fields).join('、')} 的值不对`;
};
