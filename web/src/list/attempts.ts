// 学习情况 filters (D34, Q4): the day range and subject drive everything; the rest only the 答题记录 list,
// which shows mistakes unless 全部 is picked. Pure.
import { SUBJECT_LABELS, TRANSFER_VARIANTS } from '@tutor/shared';
import type { Field } from './ListControls';
import type { Query } from './query';

export const ATTEMPT_KEYS = ['from', 'to', 'subject', 'source', 'result', 'skill', 'variant'] as const;

const pick = (q: Query, keys: readonly string[]) => Object.fromEntries(Object.entries(q).filter(([k]) => keys.includes(k)));

export const summaryParams = (q: Query): Query => pick(q, ['from', 'to', 'subject']);

export const historyParams = (q: Query): Query => {
  const { result, ...rest } = pick(q, [...ATTEMPT_KEYS, 'knowledgeId', 'page']);
  if (result === 'all') return rest;
  return { ...rest, result: result ?? 'wrong' };
};

export const attemptFields = (skills: readonly string[], chosen?: string): Field[] => [
  { key: 'from', label: '从', type: 'date' },
  { key: 'to', label: '到', type: 'date' },
  { key: 'subject', label: '科目', type: 'select', options: (['math', 'chinese', 'english'] as const).map((s) => [s, SUBJECT_LABELS[s][0]] as const) },
  { key: 'source', label: '来源', type: 'select', options: [['homework', '作业'], ['practice', '练习']] },
  { key: 'result', label: '对错', type: 'select', all: '只看错题', options: [['all', '全部'], ['right', '只看做对的']] },
  { key: 'skill', label: '知识点', type: 'select', options: [...skills, ...(chosen && !skills.includes(chosen) ? [chosen] : [])].map((s) => [s, s] as const) },
  { key: 'variant', label: '移多补少变式', type: 'select', options: TRANSFER_VARIANTS.map((v) => [v, v] as const) },
];
